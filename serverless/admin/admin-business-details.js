import { checkIsSuperAdmin, checkFeatureAccess } from '../_lib/entitlement.js'
import { getAuthenticatedUser, getSupabaseAdmin, json, method } from '../_lib/payment.js'

const USAGE_TABLES = {
  max_products: 'inventory_products',
  max_customers: 'customers',
  max_employees: 'staff',
  max_memberships: 'memberships',
  max_monthly_invoices: 'sales_orders',
}

async function getUsage(admin, businessId, limit) {
  const limitKey = Object.keys(limit || {}).find((key) => key in USAGE_TABLES)
  if (!limitKey) return null

  let query = admin
    .from(USAGE_TABLES[limitKey])
    .select('id', { count: 'exact', head: true })
    .eq('business_id', businessId)

  if (limitKey === 'max_monthly_invoices') {
    const monthStart = new Date()
    monthStart.setUTCDate(1)
    monthStart.setUTCHours(0, 0, 0, 0)
    query = query.gte('created_at', monthStart.toISOString())
  }

  const { count, error } = await query
  if (error) throw error
  return count || 0
}

export default async function handler(req, res) {
  const user = await getAuthenticatedUser(req)
  if (!user) return json(res, 401, { error: 'Authentication required' })

  const admin = getSupabaseAdmin()

  try {
    if (!(await checkIsSuperAdmin(admin, user.id))) {
      return json(res, 403, { error: 'Super admin access required' })
    }

    const businessId = req.query.id
    if (!businessId) return json(res, 400, { error: 'business id is required' })

    if (req.method === 'PUT') {
      const { name, business_type, business_size } = req.body || {}
      if (typeof name !== 'string' || !name.trim()) {
        return json(res, 400, { error: 'Business name is required' })
      }
      if (
        (business_type !== undefined && business_type !== null && typeof business_type !== 'string') ||
        (business_size !== undefined && business_size !== null && typeof business_size !== 'string')
      ) {
        return json(res, 400, { error: 'Business type and size must be text' })
      }

      const update = {
        name: name.trim(),
        updated_at: new Date().toISOString(),
      }
      if (business_type !== undefined) update.business_type = business_type?.trim() || null
      if (business_size !== undefined) update.business_size = business_size?.trim() || null

      const { data, error } = await admin
        .from('businesses')
        .update(update)
        .eq('id', businessId)
        .select('id, name, business_type, business_size, features, created_at, owner_id')
        .maybeSingle()
      if (error) throw error
      if (!data) return json(res, 404, { error: 'Business not found' })
      return json(res, 200, { business: data })
    }

    if (req.method !== 'GET') return method(res, ['GET', 'PUT'])

    const { data: business, error: businessError } = await admin
      .from('businesses')
      .select('id, name, business_type, business_size, features, created_at, owner_id')
      .eq('id', businessId)
      .maybeSingle()
    if (businessError) throw businessError
    if (!business) return json(res, 404, { error: 'Business not found' })

    const [
      { data: profile, error: profileError },
      { data: subscriptions, error: subscriptionsError },
      { data: features, error: featuresError },
      { data: overrides, error: overridesError },
    ] = await Promise.all([
      admin.from('profiles').select('id, full_name, email').eq('id', business.owner_id).maybeSingle(),
      admin
        .from('subscriptions')
        .select('*, plans:plan_id (id, name, slug, description, amount, currency, billing_interval)')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false }),
      admin.from('features').select('*').order('category').order('name'),
      admin
        .from('business_feature_overrides')
        .select('*')
        .eq('business_id', businessId),
    ])

    if (profileError) throw profileError
    if (subscriptionsError) throw subscriptionsError
    if (featuresError) throw featuresError
    if (overridesError) throw overridesError

    const owner = profile || { id: business.owner_id, full_name: null, email: null }
    const featureDetails = await Promise.all((features || []).map(async (feature) => {
      const entitlement = feature.is_active
        ? await checkFeatureAccess(admin, businessId, feature.feature_key, business.owner_id)
        : { hasAccess: false, limit: {}, source: 'inactive' }
      const override = (overrides || []).find((item) => item.feature_id === feature.id)
      const used = entitlement.hasAccess
        ? await getUsage(admin, businessId, entitlement.limit)
        : null
      const limitKey = Object.keys(entitlement.limit || {}).find((key) => key in USAGE_TABLES)
      const quota = limitKey ? Number(entitlement.limit[limitKey]) : null

      return {
        ...feature,
        hasAccess: entitlement.hasAccess,
        limit: entitlement.limit,
        source: entitlement.source,
        used,
        remaining: quota === null || used === null ? null : Math.max(0, quota - used),
        override: override || null,
      }
    }))

    const activeSubscription = (subscriptions || []).find((subscription) =>
      ['active', 'authenticated'].includes(subscription.status) &&
      (!subscription.current_end || new Date(subscription.current_end).getTime() > Date.now())
    ) || null
    let effectivePlan = activeSubscription?.plans || null
    if (!effectivePlan) {
      const { data: freePlan, error: freePlanError } = await admin
        .from('plans')
        .select('id, name, slug, description, amount, currency, billing_interval')
        .eq('slug', 'free')
        .maybeSingle()
      if (freePlanError) throw freePlanError
      effectivePlan = freePlan
    }

    return json(res, 200, {
      business,
      owner,
      subscriptions: subscriptions || [],
      subscription: activeSubscription,
      effectivePlan,
      features: featureDetails,
    })
  } catch (error) {
    console.error('admin-business-details failed', { code: error?.code, message: error?.message })
    return json(res, 500, { error: 'Failed to load business details' })
  }
}
