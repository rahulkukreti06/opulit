export function searchDashboard(records, members, term) {
  if (!term) return []
  const digits = /^[+\d().\s-]+$/.test(term) ? term.replace(/\D/g, '') : ''
  const matches = records.filter(item => item.label?.toLowerCase().includes(term))
  for (const member of members) {
    const emailMatch = member.email?.toLowerCase().includes(term)
    const phoneMatch = digits && member.phone?.replace(/\D/g, '').includes(digits)
    if (emailMatch || phoneMatch || member.name?.toLowerCase().includes(term)) {
      matches.push({
        id: member.id,
        type: 'Member',
        label: member.name,
        contact: emailMatch ? member.email : member.phone || member.email,
      })
    }
  }
  return matches.sort((a, b) => Number(b.label?.toLowerCase() === term) - Number(a.label?.toLowerCase() === term)).slice(0, 10)
}
