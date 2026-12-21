export function todayKey() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date())
}

export function dateForDuration(start, duration, unit = 'months') {
  const date = new Date((start || todayKey()) + 'T00:00:00Z')
  if (unit === 'days') date.setUTCDate(date.getUTCDate() + Number(duration))
  else {
    const day = date.getUTCDate()
    date.setUTCMonth(date.getUTCMonth() + Number(duration) + 1, 0)
    date.setUTCDate(Math.min(day, date.getUTCDate()))
  }
  return date.toISOString().slice(0, 10)
}

export function renewalDate(member, paid, plan) {
  if (!paid) return ''
  const due = member.next_payment_due_at
  if (!member.paid_monthly && due > paid) return due
  if (!plan) return ''
  return dateForDuration(due > paid ? due : paid, plan.months, plan.durationUnit)
}
