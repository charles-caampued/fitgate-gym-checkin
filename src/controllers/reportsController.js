import * as analyticsService from '../services/analyticsService.js';
import * as analyticsRepository from '../repositories/analyticsRepository.js';
import settingsService from '../services/settingsService.js';
import audit from '../services/auditService.js';
import { toCsv } from '../utils/csv.js';
import { formatManilaDateTime } from '../utils/time.js';
import { isFormError, safeValues } from '../utils/forms.js';
import { notFound } from '../utils/errors.js';
import { peakHourPng } from '../services/chartImageService.js';

/* ---------- analytics ---------- */

function analyticsPage(req, res) {
  res.render('admin/analytics', { pageTitle: 'Analytics', report: analyticsService.report(req.query) });
}

function analyticsAttendanceApi(req, res) {
  const r = analyticsService.report(req.query);
  res.json({ data: { range: r.range, ...r.attendance } });
}

function analyticsRevenueApi(req, res) {
  const r = analyticsService.report(req.query);
  res.json({ data: { range: r.range, ...r.revenue } });
}

/**
 * GET /api/reports/peak-hours.png?from=&to= (owner) — the peak-hour chart as a PNG made by
 * QuickChart. Answers 503 JSON with a friendly message when QuickChart is unavailable.
 */
async function peakHourChart(req, res) {
  const r = analyticsService.report(req.query);
  const png = await peakHourPng(r);
  res
    .type('png')
    .set('Cache-Control', 'private, max-age=300')
    .set('Content-Disposition', `inline; filename="fitgate-peak-hours-${r.range.fromDate}-to-${r.range.toDate}.png"`)
    .send(png);
}

/* ---------- reports / CSV ---------- */

function reportsPage(req, res) {
  res.render('admin/reports', { pageTitle: 'Reports', range: analyticsService.parseRange(req.query) });
}

const dt = (iso) => (iso ? formatManilaDateTime(iso) : '');
const peso = (c) => (Number.isInteger(c) ? (c / 100).toFixed(2) : '');

/**
 * GET /admin/reports/:type.csv — owner only. Contact details are left out unless
 * "include_contacts=1" is ticked, so routine exports carry as little personal data as possible.
 */
function csv(req, res) {
  const type = req.params.type;
  const range = analyticsService.parseRange(req.query);
  const contacts = req.query.include_contacts === '1';
  let rows;
  let columns;
  if (type === 'members') {
    rows = analyticsRepository.exportMembers(new Date().toISOString());
    columns = [
      ['Member ID', (r) => r.member_code],
      ['Name', (r) => r.full_name],
      ['Membership', (r) => (r.is_active ? 'active' : r.access_until ? 'expired' : 'never paid')],
      ['Access until (Manila)', (r) => dt(r.access_until)],
      ['Account', (r) => r.account_status],
      ['Registered', (r) => dt(r.created_at)],
      ['Channel', (r) => r.registration_channel],
    ];
    if (contacts) {
      columns.push(['Email', (r) => (r.email && !r.email.endsWith('@no-login.invalid') ? r.email : '')], ['Phone', (r) => r.phone || '']);
    }
  } else if (type === 'attendance') {
    rows = analyticsRepository.exportAttendance(range.fromIso, range.toIso);
    columns = [
      ['Visit', (r) => r.id],
      ['Member ID', (r) => r.member_code],
      ['Name', (r) => r.full_name],
      ['Checked in (Manila)', (r) => dt(r.checked_in_at)],
      ['Checked out (Manila)', (r) => dt(r.checked_out_at)],
      ['In by', (r) => r.check_in_method],
      ['Out by', (r) => r.check_out_method || ''],
      ['Over capacity', (r) => (r.capacity_override ? 'yes' : '')],
      ['Correction reason', (r) => r.correction_reason || ''],
    ];
  } else if (type === 'payments') {
    rows = analyticsRepository.exportPayments(range.fromIso, range.toIso);
    columns = [
      ['Reference', (r) => r.reference],
      ['Receipt', (r) => r.receipt_number || ''],
      ['Member ID', (r) => r.member_code],
      ['Name', (r) => r.full_name],
      ['Plan', (r) => r.plan_name_snapshot],
      ['Amount (PHP)', (r) => peso(r.amount_centavos)],
      ['Method', (r) => r.method],
      ['Status', (r) => r.status],
      ['Created (Manila)', (r) => dt(r.created_at)],
      ['Paid (Manila)', (r) => dt(r.paid_at)],
    ];
  } else {
    throw notFound('No such report.');
  }
  audit.record(req.user.id, 'report.exported', 'report', type, { from: range.fromDate, to: range.toDate, contacts, rows: rows.length });
  const name = type === 'members' ? `fitgate-members-${range.toDate}.csv` : `fitgate-${type}-${range.fromDate}-to-${range.toDate}.csv`;
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' });
  res.send(toCsv(rows, columns));
}

/* ---------- settings ---------- */

function settingsView(res, { values, errors = {}, error = null, status = 200 }) {
  return res.status(status).render('admin/settings', { pageTitle: 'Gym settings', values, errors, error });
}

function settingsPage(req, res) {
  settingsView(res, { values: settingsService.get() });
}

function saveSettings(req, res, next) {
  try {
    settingsService.update(req.body, req.user);
    req.flash('success', 'Settings saved. The website shows the new details now.');
    return res.redirect(303, '/admin/settings');
  } catch (err) {
    if (!isFormError(err)) return next(err);
    return settingsView(res, { values: { ...settingsService.get(), ...safeValues(req.body), show_public_crowd: req.body.show_public_crowd ? 1 : 0 }, errors: err.details || {}, error: err.message, status: 422 });
  }
}

export { analyticsPage, analyticsAttendanceApi, analyticsRevenueApi, peakHourChart, reportsPage, csv, settingsPage, saveSettings };
