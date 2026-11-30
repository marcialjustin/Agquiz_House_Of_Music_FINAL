// Numbers for the admin Overview page.
const coachService = require('./coachService');
const bandService = require('./bandBookingService');
const analyticsModel = require('../../models/admin/analyticsModel');

const pad = value => String(value).padStart(2, '0');
const dateKey = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const monthKey = date => dateKey(date).slice(0, 7);
const daysLeft = iso => Math.max(1, Math.ceil((new Date(iso) - Date.now()) / 86400000));

const percentageChange = (current, previous) => {
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
};

const analyticsCards = async () => {
  const now = new Date();
  const months = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1);
    return {
      key: monthKey(date),
      label: date.toLocaleDateString('en-US', { month: 'short' })
    };
  });
  const from = `${months[0].key}-01`;
  const to = dateKey(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  const [soloBookingDays, bandBookingDays, paymentDays] = await Promise.all([
    analyticsModel.lessonBookingsInRange(from, to),
    analyticsModel.bandBookingsInRange(from, to),
    analyticsModel.paymentsInRange(from, to)
  ]);

  const monthly = new Map(months.map(month => [month.key, {
    ...month,
    soloBookings: 0,
    bandBookings: 0,
    soloPayments: 0,
    bandPayments: 0
  }]));
  const addDailyTotals = (rows, key) => {
    rows.forEach(row => {
      const month = monthly.get(String(row.day).slice(0, 7));
      if (month) month[key] += Number(row.total || 0);
    });
  };
  addDailyTotals(soloBookingDays, 'soloBookings');
  addDailyTotals(bandBookingDays, 'bandBookings');
  paymentDays.forEach(row => {
    const month = monthly.get(String(row.day).slice(0, 7));
    if (!month) return;
    month.soloPayments += Number(row.solo || 0);
    month.bandPayments += Number(row.band || 0);
  });

  const currentMonth = monthly.get(monthKey(now));
  const previousMonth = monthly.get(monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 1)));
  const cards = [
    { key: 'soloBookings', label: 'Solo bookings', format: 'number', color: 'solo' },
    { key: 'bandBookings', label: 'Band bookings', format: 'number', color: 'band' },
    { key: 'soloPayments', label: 'Solo payments', format: 'peso', color: 'solo' },
    { key: 'bandPayments', label: 'Band payments', format: 'peso', color: 'band' }
  ];

  return cards.map(card => ({
    ...card,
    value: currentMonth[card.key],
    change: percentageChange(currentMonth[card.key], previousMonth[card.key]),
    trend: months.map(month => monthly.get(month.key)[card.key])
  }));
};

const attentionItems = coaches => {
  const expiredInvites = coaches.filter(c => c.status === 'expired').map(c => ({
    id: `expired-${c.id}`, title: `${c.name}’s invite expired`,
    detail: 'They can’t log in yet', actions: [{ label: 'Send new invite', to: `/admin/coaches?coachId=${c.id}`, primary: true }]
  }));
  const pendingInvites = coaches.filter(c => c.status === 'invited').map(c => ({
    id: `invited-${c.id}`, title: `Waiting for ${c.name} to set a password`,
    detail: `Invite sent · expires in ${daysLeft(c.inviteExpiresAt)} days`, actions: [{ label: 'Review', to: `/admin/coaches?coachId=${c.id}` }]
  }));
  return [...expiredInvites, ...pendingInvites];
};

const bandAttention = pending => pending.slice(0, 3).map(b => ({
  id: `band-${b.id}`,
  title: `Band booking request · ${b.requester}`,
  detail: `For ${b.forName} · ${b.date} ${b.start}–${b.end} · ${b.availability.free ? 'all band members free' : b.availability.noBand ? 'no band members set up' : 'time conflict'}`,
  actions: [{ label: 'Review', to: `/admin/band-bookings?tab=pending&bookingId=${b.id}`, primary: b.availability.free }]
}));

exports.get = async () => {
  const [coaches, pending, bandReminders, cards] = await Promise.all([
    coachService.list(),
    bandService.pendingForOverview(),
    bandService.reminders(),
    analyticsCards()
  ]);
  const bandReminderItems = bandReminders.map(b => ({
    id: `band-reminder-${b.id}`,
    title: `Band booking is coming up soon · ${b.requester}`,
    detail: `${b.for_name} · ${b.date} ${b.start_time}–${b.end_time} · Contact the requester if they need to reschedule.`,
    actions: [{ label: 'Review', to: `/admin/band-bookings?tab=confirmed&bookingId=${b.id}` }]
  }));
  return {
    analyticsCards: cards,
    attention: [...bandReminderItems, ...bandAttention(pending), ...attentionItems(coaches)]
  };
};