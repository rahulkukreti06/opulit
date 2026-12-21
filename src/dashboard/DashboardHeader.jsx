import { useEffect, useRef, useState } from 'react'
import { ChevronDown, LogOut, Search, X } from 'lucide-react'
import DashboardHelp from './DashboardHelp'
import DashboardAlerts from './DashboardAlerts'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { supabase } from '../lib/supabase'
import { useBusinessLookup } from '../hooks/useBusinessLookup'
import { useEntitlements } from '../hooks/useEntitlements'
import { searchDashboard } from './searchDashboard.js'

export default function DashboardHeader({ memberships, searchData }) {
  const { user, signOut } = useAuth()
  const { businessId, error: businessError } = useBusinessLookup(user.id)
  const { hasFeature } = useEntitlements(businessId)
  const canSearchMembers = hasFeature('membership_management')
  const loadMembers = canSearchMembers && !memberships
  const [memberResult, setMemberResult] = useState(null)
  const navigate = useNavigate()
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const profileMenuRef = useRef(null)
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [loadedData, setLoadedData] = useState(null)
  const [searchError, setSearchError] = useState('')
  const displayName = user.user_metadata?.full_name || user.email?.split('@')[0] || 'User'
  const avatar = user.user_metadata?.avatar_url || user.user_metadata?.picture || user.avatar_url || null
  const initial = (displayName.trim().charAt(0) || 'U').toUpperCase()

  async function handleSignOut() { await signOut(); navigate('/login', { replace: true }) }

  useEffect(() => {
    if (!profileMenuOpen) return

    function closeProfileMenu(event) {
      if (event.key === 'Escape' || ((event.type === 'pointerdown' || event.type === 'click') && !profileMenuRef.current?.contains(event.target))) {
        setProfileMenuOpen(false)
      }
    }

    document.addEventListener('pointerdown', closeProfileMenu, true)
    document.addEventListener('click', closeProfileMenu, true)
    document.addEventListener('keydown', closeProfileMenu)
    return () => {
      document.removeEventListener('pointerdown', closeProfileMenu, true)
      document.removeEventListener('click', closeProfileMenu, true)
      document.removeEventListener('keydown', closeProfileMenu)
    }
  }, [profileMenuOpen])

  useEffect(() => {
    let active = true
    async function loadSearchRecords() {
      if (!businessId || searchData) return
      const [customers, products, invoices] = await Promise.all([
        supabase.from('customers').select('id, name').eq('business_id', businessId),
        supabase.from('inventory_products').select('id, name').eq('business_id', businessId),
        supabase.from('sales_orders').select('id, invoice_number').eq('business_id', businessId).eq('status', 'completed'),
      ])
      if (!active) return
      setSearchError(customers.error || products.error || invoices.error ? 'Some search results are unavailable.' : '')
      setLoadedData({ customers: customers.data, products: products.data, invoices: invoices.data })
    }
    loadSearchRecords()
    return () => { active = false }
  }, [businessId, searchData])

  useEffect(() => {
    if (!businessId || !loadMembers) return
    let active = true
    supabase.from('memberships').select('id, name, phone, email').eq('business_id', businessId)
      .then(({ data, error }) => {
        if (active) setMemberResult({ businessId, data, error })
      })
    return () => { active = false }
  }, [businessId, loadMembers])

  const term = query.trim().toLowerCase()
  const { customers, products, invoices } = searchData ?? loadedData ?? {}
  const records = term ? [
    ...(customers || []).map((item) => ({ id: item.id, label: item.name, type: 'Customer', path: '/dashboard/customers' })),
    ...(products || []).map((item) => ({ id: item.id, label: item.name, type: 'Product', path: '/dashboard/inventory' })),
    ...(invoices || []).map((item) => ({ id: item.id, label: item.invoice_number || `INV-${item.id.slice(0, 4).toUpperCase()}`, type: 'Invoice', path: '/dashboard/billing' })),
  ] : []
  const memberLookup = loadMembers && memberResult?.businessId === businessId ? memberResult : null
  const results = searchDashboard(records, canSearchMembers ? memberships ?? memberLookup?.data ?? [] : [], term)
  const loadingMembers = loadMembers && !memberLookup
  const searchLabel = canSearchMembers ? 'Search members, customers, products, invoices' : 'Search customers, products, invoices'
  const dropdown = term && <div className="dashboard-global-results" role="status">
    {results.map((item) => (
      <button key={item.type + '-' + item.id} type="button" onClick={() => {
        setQuery('')
        setMobileSearchOpen(false)
        navigate(item.type === 'Member'
          ? '/dashboard/memberships?member=' + encodeURIComponent(item.id)
          : item.path + '?search=' + encodeURIComponent(item.label))
      }}>
        <span>{item.label}{item.contact && <small><br />{item.contact}</small>}</span>
        <small>{item.type}</small>
      </button>
    ))}
    {businessError || searchError || memberLookup?.error ? <p>{businessError ? 'Search is unavailable.' : searchError || 'Member search is unavailable.'}</p>
      : loadingMembers ? <p>Searching members?</p> : !results.length && <p>No matching results.</p>}
  </div>
  const input = (autoFocus = false) => <input type="search" autoFocus={autoFocus} value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') { setQuery(''); setMobileSearchOpen(false) } }} placeholder={searchLabel + "..."} aria-label={searchLabel} />

  return <header className="dashboard-header"><div className="dashboard-global-search"><label className="dashboard-search"><Search size={18} strokeWidth={2.2} aria-hidden="true" />{input()}</label>{!mobileSearchOpen && dropdown}</div>{mobileSearchOpen && <div className="dashboard-mobile-search-overlay"><label className="dashboard-mobile-search"><Search size={18} strokeWidth={2.2} aria-hidden="true" />{input(true)}<button type="button" aria-label="Close search" onClick={() => { setMobileSearchOpen(false); setQuery('') }}><X size={18} /></button></label>{dropdown}</div>}<div className="dashboard-header-actions"><button className="dashboard-mobile-search-button" type="button" aria-label="Open search" onClick={() => setMobileSearchOpen(true)}><Search size={20} strokeWidth={2} /></button><DashboardAlerts /><DashboardHelp /><div className="dashboard-profile" ref={profileMenuRef}><button className="dashboard-profile-button" type="button" aria-expanded={profileMenuOpen} aria-haspopup="menu" onClick={() => setProfileMenuOpen((isOpen) => !isOpen)}>{avatar ? <img src={avatar} alt="Profile" className="dashboard-avatar dashboard-avatar-image" /> : <span className="dashboard-avatar" aria-hidden="true">{initial}</span>}<span className="dashboard-profile-name">{displayName}</span><ChevronDown size={16} strokeWidth={2} aria-hidden="true" /></button>{profileMenuOpen && <div className="dashboard-profile-menu" role="menu"><button type="button" role="menuitem" onClick={handleSignOut}><LogOut size={14} strokeWidth={2} aria-hidden="true" />Log out</button></div>}</div></div></header>
}
