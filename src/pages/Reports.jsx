import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import * as XLSX from 'xlsx';
import api from '../api/client';
import toast from 'react-hot-toast';
import { TableSkeleton } from '../components/common/Skeleton';
import Pagination from '../components/common/Pagination';
import {
  BarChart3,
  FileText,
  Building2,
  Clock,
  CheckCircle2,
  XCircle,
  Download,
  FileSpreadsheet,
  Search,
  IndianRupee,
  TrendingUp,
  Layers,
  Wallet
} from 'lucide-react';

const APPROVED_STATUSES = ['Approved', 'Sanction number generated', 'SANCTION NUMBER GENERATED', 'COMPLETE', 'PO CREATED', 'ASSET CREATED'];
const REJECTED_STATUSES = ['Rejected', 'REJECT', 'FAIL'];
const PENDING_STATUSES  = ['Pending', 'Initiated', 'IN PROGRESS', 'IN STOCK'];

function getStatusBadgeClass(status) {
  if (APPROVED_STATUSES.includes(status)) return 'badge-success';
  if (REJECTED_STATUSES.includes(status)) return 'badge-danger';
  if (PENDING_STATUSES.includes(status)) return 'badge-warning';
  return 'badge-info';
}

const fmtINR = (v) => `₹${Number(v || 0).toLocaleString('en-IN')}`;

const REPORT_TABS = [
  { key: 'all_capex',     label: 'All Capex Report',   icon: <FileText size={16} /> },
  { key: 'budget_report', label: 'Budget Report',      icon: <Wallet size={16} /> },
  { key: 'budget_actual', label: 'Budget Vs Actual',   icon: <BarChart3 size={16} /> },
  { key: 'ytd',           label: 'YTD Report (SBU)',   icon: <Building2 size={16} /> },
  { key: 'yoy',           label: 'YoY Report',         icon: <TrendingUp size={16} /> },
  { key: 'asset_wise',    label: 'Asset-Wise Report',  icon: <Layers size={16} /> },
];

export default function Reports() {
  const navigate = useNavigate();
  const currentYear = new Date().getFullYear();
  const years = useMemo(() => [currentYear + 1, currentYear, currentYear - 1, currentYear - 2, currentYear - 3, currentYear - 4], [currentYear]);

  const [tab, setTab] = useState('all_capex');
  const [loading, setLoading] = useState(true);

  // Master dropdowns
  const [assetGroups, setAssetGroups] = useState([]);
  const [budgetTypes, setBudgetTypes] = useState([]);

  // Data per report tab
  const [requests, setRequests] = useState([]);
  const [budgetActual, setBudgetActual] = useState([]);
  const [ytdRows, setYtdRows] = useState([]);
  const [yoyRows, setYoyRows] = useState([]);
  const [assetRows, setAssetRows] = useState([]);

  // Filters
  const [filters, setFilters] = useState({
    year: String(currentYear),
    status: '',
    request_type: '',
    asset_group: '',
    budget_type: '',
    from_date: '',
    to_date: '',
    sbu: '',
    search: ''
  });

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);

  useEffect(() => {
    Promise.all([
      api.get('/masters/asset-groups'),
      api.get('/masters/budget-types')
    ]).then(([ag, bt]) => {
      if (ag.data.success) setAssetGroups(ag.data.data || []);
      if (bt.data.success) setBudgetTypes(bt.data.data || []);
    }).catch(() => {});
  }, []);

  const fetchActiveReport = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === 'all_capex') {
        const p = new URLSearchParams({
          year: filters.year,
          status: filters.status,
          request_type: filters.request_type,
          asset_group: filters.asset_group,
          from_date: filters.from_date,
          to_date: filters.to_date,
          sbu: filters.sbu,
          search: filters.search
        }).toString();
        const { data } = await api.get(`/reports/all-requests?${p}`);
        if (data.success) setRequests(data.data || []);
      } else if (tab === 'budget_actual' || tab === 'budget_report') {
        const p = new URLSearchParams({
          year: filters.year,
          asset_group: filters.asset_group,
          budget_type: filters.budget_type,
          sbu: filters.sbu,
          search: filters.search
        }).toString();
        const { data } = await api.get(`/reports/budget-actual?${p}`);
        if (data.success) setBudgetActual(data.data || []);
      } else if (tab === 'ytd') {
        const { data } = await api.get(`/reports/ytd?year=${filters.year === 'all' ? currentYear : filters.year}`);
        if (data.success) setYtdRows(data.data || []);
      } else if (tab === 'yoy') {
        const { data } = await api.get('/reports/yoy');
        if (data.success) setYoyRows(data.data || []);
      } else if (tab === 'asset_wise') {
        const p = new URLSearchParams({
          year: filters.year,
          asset_group: filters.asset_group
        }).toString();
        const { data } = await api.get(`/reports/asset-wise?${p}`);
        if (data.success) setAssetRows(data.data || []);
      }
      setPage(1);
    } catch {
      toast.error('Failed to load report data');
    } finally {
      setLoading(false);
    }
  }, [tab, filters, currentYear]);

  useEffect(() => {
    fetchActiveReport();
  }, [fetchActiveReport]);

  const f = (k) => (e) => setFilters(prev => ({ ...prev, [k]: e.target.value }));

  const resetFilters = () => {
    setFilters({
      year: String(currentYear),
      status: '',
      request_type: '',
      asset_group: '',
      budget_type: '',
      from_date: '',
      to_date: '',
      sbu: '',
      search: ''
    });
  };

  // Current active dataset for pagination & CSV/Excel export
  const activeRows = useMemo(() => {
    if (tab === 'all_capex') return requests;
    if (tab === 'budget_actual' || tab === 'budget_report') return budgetActual;
    if (tab === 'ytd') return ytdRows;
    if (tab === 'yoy') return yoyRows;
    return assetRows;
  }, [tab, requests, budgetActual, ytdRows, yoyRows, assetRows]);

  const paginatedRows = useMemo(() => {
    const start = (page - 1) * limit;
    return activeRows.slice(start, start + limit);
  }, [activeRows, page, limit]);

  const exportCSV = () => {
    if (!activeRows.length) {
      toast.error('No data to export');
      return;
    }
    const headers = Object.keys(activeRows[0]);
    const esc = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const csv = '\uFEFF' + [
      headers.map(esc).join(','),
      ...activeRows.map(r => headers.map(h => esc(r[h])).join(','))
    ].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `GCARS_${tab}_${filters.year || 'all'}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success(`Exported ${activeRows.length} rows to CSV`);
  };

  const exportExcel = () => {
    if (!activeRows.length) {
      toast.error('No data to export');
      return;
    }
    const wb = XLSX.utils.book_new();

    if (tab === 'all_capex') {
      const capexRows = requests.filter(r => String(r.request_type || '').toUpperCase() !== 'OPEX' && !String(r.budget_type || '').toUpperCase().includes('OPEX'));
      const opexRows  = requests.filter(r => String(r.request_type || '').toUpperCase() === 'OPEX' || String(r.budget_type || '').toUpperCase().includes('OPEX'));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(capexRows.length ? capexRows : [{ Info: 'No CAPEX records' }]), 'CAPEX');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(opexRows.length ? opexRows : [{ Info: 'No OPEX records' }]), 'OPEX');
    } else if (tab === 'budget_actual' || tab === 'budget_report') {
      // Split into CAPEX & OPEX tabs
      const mapRow = (r) => ({
        'Asset Group': r.asset_group || '',
        'Asset Type': r.asset_type || 'All Types',
        'Budget Entity': r.entity_name || '',
        'SBU': r.sbu || 'ALL',
        'Broad Function': r.broad_function || 'ALL',
        'Location': r.location || 'ALL',
        'Budget Description': r.description || '',
        'Budget Type': r.budget_type || '',
        'Year': r.year,
        'Budgeted Amount (Rs)': Number(r.budgeted_amount || 0),
        'Committed Amount (Rs)': Number(r.committed_amount || 0),
        'Consumed Amount (Rs)': Number(r.consumed_amount || 0),
        'SAP Actual Amount (Rs)': Number(r.sap_actual_amount || 0),
        'Available Balance (Rs)': Number(r.available_amount || 0),
        'Utilization %': Number(r.utilization_pct || 0)
      });
      const capexSheet = budgetActual.filter(r => Number(r.budget_type_id) !== 3).map(mapRow);
      const opexSheet  = budgetActual.filter(r => Number(r.budget_type_id) === 3).map(mapRow);
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(capexSheet.length ? capexSheet : [{ Info: 'No CAPEX budgets' }]), 'CAPEX');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(opexSheet.length ? opexSheet : [{ Info: 'No OPEX budgets' }]), 'OPEX');
    } else {
      const ws = XLSX.utils.json_to_sheet(activeRows);
      XLSX.utils.book_append_sheet(wb, ws, tab.toUpperCase().slice(0, 31));
    }

    XLSX.writeFile(wb, `GCARS_${tab}_${filters.year || 'all'}.xlsx`);
    toast.success(`Exported ${activeRows.length} rows to Excel (.xlsx)`);
  };

  // Summary metrics for the active tab
  const summary = useMemo(() => {
    if (tab === 'all_capex') {
      const totalAmt = requests.reduce((s, r) => s + Number(r.amount_ext_gst || 0), 0);
      const approved = requests.filter(r => APPROVED_STATUSES.includes(r.status)).length;
      const pending  = requests.filter(r => PENDING_STATUSES.includes(r.status)).length;
      const rejected = requests.filter(r => REJECTED_STATUSES.includes(r.status)).length;
      return [
        { label: 'Total Requests', value: requests.length, icon: <FileText size={20} />, cls: 'blue' },
        { label: 'Approved / Sanctioned', value: approved, icon: <CheckCircle2 size={20} />, cls: 'teal' },
        { label: 'In Progress / Pending', value: pending, icon: <Clock size={20} />, cls: 'amber' },
        { label: 'Rejected / Failed', value: rejected, icon: <XCircle size={20} />, cls: 'coral' },
        { label: 'Total Value', value: fmtINR(totalAmt), icon: <IndianRupee size={20} />, cls: 'purple' },
      ];
    }
    if (tab === 'budget_actual' || tab === 'budget_report') {
      const budgeted  = budgetActual.reduce((s, r) => s + Number(r.budgeted_amount || 0), 0);
      const committed = budgetActual.reduce((s, r) => s + Number(r.committed_amount || 0), 0);
      const consumed  = budgetActual.reduce((s, r) => s + Number(r.consumed_amount || 0), 0);
      const sapActual = budgetActual.reduce((s, r) => s + Number(r.sap_actual_amount || 0), 0);
      const available = budgeted - committed - consumed;
      return [
        { label: 'Budgeted Amount', value: fmtINR(budgeted), icon: <Wallet size={20} />, cls: 'blue' },
        { label: 'Committed', value: fmtINR(committed), icon: <Clock size={20} />, cls: 'amber' },
        { label: 'Consumed', value: fmtINR(consumed), icon: <CheckCircle2 size={20} />, cls: 'teal' },
        { label: 'SAP Actual', value: fmtINR(sapActual), icon: <IndianRupee size={20} />, cls: 'purple' },
        { label: 'Available Balance', value: fmtINR(available), icon: <BarChart3 size={20} />, cls: 'blue' },
      ];
    }
    return [];
  }, [tab, requests, budgetActual]);

  return (
    <div className="page-content fade-in">
      {/* Header */}
      <div className="page-header">
        <div>
          <div className="kicker">Analytics &amp; Compliance Exports</div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <BarChart3 size={26} color="var(--primary)" /> G-CARS Reports Suite
          </h1>
          <p className="page-subtitle">
            All Capex Report, Budget Vs Actual, YTD (SBU), YoY Comparison &amp; Asset-Wise Reports
          </p>
        </div>
        <div className="page-actions" style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button className="btn btn-primary" onClick={exportExcel} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <FileSpreadsheet size={16} /> Export Excel (.xlsx)
          </button>
          <button className="btn btn-ghost" onClick={exportCSV} style={{ display: 'flex', alignItems: 'center', gap: '8px', border: '1px solid var(--border)' }}>
            <Download size={16} /> Export CSV
          </button>
        </div>
      </div>

      {/* Report Tabs */}
      <div style={{ display: 'flex', gap: 0, marginBottom: '20px', borderBottom: '2px solid var(--border)', flexWrap: 'wrap' }}>
        {REPORT_TABS.map(t => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            style={{
              display: 'flex', alignItems: 'center', gap: '8px',
              padding: '10px 18px', fontSize: '13px', fontWeight: 700,
              background: 'transparent', border: 'none', cursor: 'pointer',
              borderBottom: tab === t.key ? '3px solid var(--primary)' : '3px solid transparent',
              color: tab === t.key ? 'var(--primary)' : 'var(--text-muted)',
              marginBottom: '-2px'
            }}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {/* Summary KPIs */}
      {summary.length > 0 && (
        <div className="stat-grid" style={{ marginBottom: '20px' }}>
          {summary.map((s, idx) => (
            <div key={idx} className={`stat-card ${s.cls}`}>
              <div className={`stat-icon ${s.cls}`}>{s.icon}</div>
              <div className="stat-value" style={{ fontSize: '20px' }}>{s.value}</div>
              <div className="stat-label">{s.label}</div>
            </div>
          ))}
        </div>
      )}

      {/* Filters Bar */}
      {tab !== 'yoy' && (
        <div className="card" style={{ marginBottom: '20px', padding: '16px', display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div className="form-group" style={{ margin: 0, minWidth: '120px' }}>
            <label className="form-label" style={{ fontSize: '11px' }}>Year</label>
            <select className="form-control" value={filters.year} onChange={f('year')}>
              {tab !== 'ytd' && <option value="all">All Years</option>}
              {years.map(y => <option key={y} value={String(y)}>{y}</option>)}
            </select>
          </div>

          {(tab === 'all_capex' || tab === 'budget_actual' || tab === 'budget_report' || tab === 'asset_wise') && (
            <div className="form-group" style={{ margin: 0, minWidth: '130px' }}>
              <label className="form-label" style={{ fontSize: '11px' }}>Asset Group</label>
              <select className="form-control" value={filters.asset_group} onChange={f('asset_group')}>
                <option value="">All Groups</option>
                {assetGroups.map(ag => <option key={ag.id} value={ag.id}>{ag.name}</option>)}
              </select>
            </div>
          )}

          {tab === 'all_capex' && (
            <>
              <div className="form-group" style={{ margin: 0, minWidth: '130px' }}>
                <label className="form-label" style={{ fontSize: '11px' }}>Request Type</label>
                <select className="form-control" value={filters.request_type} onChange={f('request_type')}>
                  <option value="">All Types</option>
                  <option value="CAPEX">CAPEX</option>
                  <option value="OPEX">OPEX</option>
                  <option value="BULK">BULK</option>
                </select>
              </div>
              <div className="form-group" style={{ margin: 0, minWidth: '130px' }}>
                <label className="form-label" style={{ fontSize: '11px' }}>Status</label>
                <select className="form-control" value={filters.status} onChange={f('status')}>
                  <option value="">All Status</option>
                  <option value="Approved">Approved</option>
                  <option value="Pending">Pending</option>
                  <option value="Rejected">Rejected</option>
                </select>
              </div>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontSize: '11px' }}>From Date</label>
                <input type="date" className="form-control" value={filters.from_date} onChange={f('from_date')} />
              </div>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontSize: '11px' }}>To Date</label>
                <input type="date" className="form-control" value={filters.to_date} onChange={f('to_date')} />
              </div>
            </>
          )}

          {(tab === 'budget_actual' || tab === 'budget_report') && (
            <div className="form-group" style={{ margin: 0, minWidth: '150px' }}>
              <label className="form-label" style={{ fontSize: '11px' }}>Budget Type</label>
              <select className="form-control" value={filters.budget_type} onChange={f('budget_type')}>
                <option value="">All Budget Types</option>
                {budgetTypes.map(bt => <option key={bt.id} value={bt.id}>{bt.budget_type}</option>)}
              </select>
            </div>
          )}

          {(tab === 'all_capex' || tab === 'budget_actual' || tab === 'budget_report') && (
            <div className="form-group" style={{ margin: 0, flex: 1, minWidth: '200px' }}>
              <label className="form-label" style={{ fontSize: '11px' }}>Search</label>
              <div className="search-wrap">
                <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', opacity: 0.5 }} />
                <input
                  className="search-input"
                  style={{ paddingLeft: '32px' }}
                  placeholder="Request ID, Requester, Asset, SBU..."
                  value={filters.search}
                  onChange={f('search')}
                />
              </div>
            </div>
          )}

          <button type="button" className="btn btn-ghost btn-sm" onClick={resetFilters}>Reset</button>
          <div className="badge badge-muted">{activeRows.length} Records</div>
        </div>
      )}

      {/* Report Table */}
      {loading ? (
        <TableSkeleton rows={10} cols={8} />
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="table-wrap horizontal-scroll">
            {tab === 'all_capex' && (
              <table className="table-premium">
                <thead>
                  <tr>
                    <th>Request No</th>
                    <th>Date</th>
                    <th>Requester &amp; SBU</th>
                    <th>Asset Group / Type</th>
                    <th>Asset Name</th>
                    <th>Type</th>
                    <th style={{ textAlign: 'right' }}>Amount (₹)</th>
                    <th style={{ textAlign: 'center' }}>Status</th>
                    <th>Sanction / SAP Asset</th>
                    <th style={{ textAlign: 'center' }}>Aging</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedRows.map((r, idx) => (
                    <tr key={`${r.id}-${idx}`} onClick={() => navigate(`/requests/${r.id}`)} style={{ cursor: 'pointer' }}>
                      <td className="mono" style={{ fontWeight: 700, color: 'var(--primary)' }}>{r.capex_no}</td>
                      <td style={{ fontSize: '12px', whiteSpace: 'nowrap' }}>{r.requested_date ? new Date(r.requested_date).toLocaleDateString('en-IN') : '—'}</td>
                      <td>
                        <div style={{ fontWeight: 600, fontSize: '12.5px' }}>{r.requester_name || '—'}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-faint)' }}>{r.sbu || '—'} · {r.location || '—'}</div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600, fontSize: '12px' }}>{r.asset_group || '—'}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-faint)' }}>{r.asset_type || '—'}</div>
                      </td>
                      <td style={{ maxWidth: '220px', fontSize: '12.5px' }}>{r.asset_name || '—'}</td>
                      <td><span className={`badge ${r.request_type === 'OPEX' ? 'badge-teal' : 'badge-info'}`} style={{ fontSize: '10px' }}>{r.request_type}</span></td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtINR(r.amount_ext_gst)}</td>
                      <td style={{ textAlign: 'center' }}><span className={`badge ${getStatusBadgeClass(r.status)}`} style={{ fontSize: '10px' }}>{r.status}</span></td>
                      <td style={{ fontSize: '11.5px' }}>
                        <div>{r.sanction_no || '—'}</div>
                        {r.asset_no && <div style={{ color: 'var(--teal)' }}>SAP: {r.asset_no}</div>}
                      </td>
                      <td style={{ textAlign: 'center', fontSize: '12px' }}>{r.aging_days ?? 0}d</td>
                    </tr>
                  ))}
                  {paginatedRows.length === 0 && (
                    <tr><td colSpan={10} style={{ textAlign: 'center', padding: '50px', color: 'var(--text-faint)' }}>No matching CAPEX/OPEX requests found.</td></tr>
                  )}
                </tbody>
              </table>
            )}

            {tab === 'budget_report' && (
              <table className="table-premium">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Asset Group</th>
                    <th>Asset Type</th>
                    <th>Entity SBU</th>
                    <th>Entity Broad Function</th>
                    <th>Entity Location</th>
                    <th>Budget Description</th>
                    <th>Budget Type</th>
                    <th style={{ textAlign: 'right' }}>Budgeted Amount</th>
                    <th style={{ textAlign: 'right' }}>Committed Amount</th>
                    <th style={{ textAlign: 'right' }}>Consumed Amount</th>
                    <th style={{ textAlign: 'right' }}>SAP Actual Amount</th>
                    <th style={{ textAlign: 'center' }}>Year</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedRows.map((r, idx) => (
                    <tr key={`${r.id}-${idx}`}>
                      <td>{((page - 1) * limit) + idx + 1}</td>
                      <td style={{ fontWeight: 600 }}>{r.asset_group || '—'}</td>
                      <td>{r.asset_type || 'All Types'}</td>
                      <td>{r.sbu || 'ALL'}</td>
                      <td>{r.broad_function || 'ALL'}</td>
                      <td>{r.location || 'ALL'}</td>
                      <td style={{ maxWidth: '200px', fontSize: '12px' }}>{r.description || '—'}</td>
                      <td><span className={`badge ${Number(r.budget_type_id) === 3 ? 'badge-teal' : 'badge-amber'}`} style={{ fontSize: '10px' }}>{r.budget_type}</span></td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtINR(r.budgeted_amount)}</td>
                      <td style={{ textAlign: 'right' }}>{fmtINR(r.committed_amount)}</td>
                      <td style={{ textAlign: 'right' }}>{fmtINR(r.consumed_amount)}</td>
                      <td style={{ textAlign: 'right' }}>{fmtINR(r.sap_actual_amount)}</td>
                      <td style={{ textAlign: 'center', fontWeight: 700 }}>{r.year}</td>
                    </tr>
                  ))}
                  {paginatedRows.length === 0 && (
                    <tr><td colSpan={13} style={{ textAlign: 'center', padding: '50px', color: 'var(--text-faint)' }}>No budget report records found for this Calendar Year.</td></tr>
                  )}
                </tbody>
              </table>
            )}

            {tab === 'budget_actual' && (
              <table className="table-premium">
                <thead>
                  <tr>
                    <th>Sl No</th>
                    <th>Asset Group</th>
                    <th>Asset Type</th>
                    <th>Budget Type</th>
                    <th>SBU / Function / Location</th>
                    <th style={{ textAlign: 'right' }}>Budgeted (₹)</th>
                    <th style={{ textAlign: 'right' }}>Committed (₹)</th>
                    <th style={{ textAlign: 'right' }}>Consumed (₹)</th>
                    <th style={{ textAlign: 'right' }}>SAP Actual (₹)</th>
                    <th style={{ textAlign: 'right' }}>Available (₹)</th>
                    <th style={{ textAlign: 'center' }}>Util %</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedRows.map((r, idx) => (
                    <tr key={`${r.id}-${idx}`}>
                      <td>{((page - 1) * limit) + idx + 1}</td>
                      <td style={{ fontWeight: 600 }}>{r.asset_group || '—'}</td>
                      <td>{r.asset_type || 'All Types'}</td>
                      <td><span className={`badge ${Number(r.budget_type_id) === 3 ? 'badge-teal' : 'badge-amber'}`} style={{ fontSize: '10px' }}>{r.budget_type}</span></td>
                      <td>
                        <div style={{ fontWeight: 600, fontSize: '12.5px' }}>{r.sbu} · {r.broad_function}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-faint)' }}>{r.location}</div>
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtINR(r.budgeted_amount)}</td>
                      <td style={{ textAlign: 'right' }}>{fmtINR(r.committed_amount)}</td>
                      <td style={{ textAlign: 'right' }}>{fmtINR(r.consumed_amount)}</td>
                      <td style={{ textAlign: 'right' }}>{fmtINR(r.sap_actual_amount)}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: Number(r.available_amount) < 0 ? 'var(--coral)' : 'var(--teal)' }}>{fmtINR(r.available_amount)}</td>
                      <td style={{ textAlign: 'center', fontWeight: 700 }}>{Number(r.utilization_pct || 0).toFixed(1)}%</td>
                    </tr>
                  ))}
                  {paginatedRows.length === 0 && (
                    <tr><td colSpan={11} style={{ textAlign: 'center', padding: '50px', color: 'var(--text-faint)' }}>No active budget allocations found for this year.</td></tr>
                  )}
                </tbody>
              </table>
            )}

            {tab === 'ytd' && (
              <table className="table-premium">
                <thead>
                  <tr>
                    <th>Sl No</th>
                    <th>SBU</th>
                    <th style={{ textAlign: 'center' }}>Total Req</th>
                    <th style={{ textAlign: 'center' }}>Approved</th>
                    <th style={{ textAlign: 'center' }}>Pending</th>
                    <th style={{ textAlign: 'center' }}>Rejected</th>
                    <th style={{ textAlign: 'right' }}>Requested Value</th>
                    <th style={{ textAlign: 'right' }}>Approved Value</th>
                    <th style={{ textAlign: 'right' }}>Budgeted</th>
                    <th style={{ textAlign: 'right' }}>Consumed</th>
                    <th style={{ textAlign: 'center' }}>Util %</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedRows.map((r, idx) => (
                    <tr key={idx}>
                      <td>{((page - 1) * limit) + idx + 1}</td>
                      <td style={{ fontWeight: 700 }}>{r.sbu}</td>
                      <td style={{ textAlign: 'center', fontWeight: 700 }}>{r.total_requests}</td>
                      <td style={{ textAlign: 'center', color: 'var(--teal)', fontWeight: 600 }}>{r.approved_count}</td>
                      <td style={{ textAlign: 'center', color: 'var(--primary)', fontWeight: 600 }}>{r.pending_count}</td>
                      <td style={{ textAlign: 'center', color: 'var(--coral)', fontWeight: 600 }}>{r.rejected_count}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtINR(r.requested_amount)}</td>
                      <td style={{ textAlign: 'right' }}>{fmtINR(r.approved_amount)}</td>
                      <td style={{ textAlign: 'right' }}>{fmtINR(r.budgeted_amount)}</td>
                      <td style={{ textAlign: 'right' }}>{fmtINR(r.consumed_amount)}</td>
                      <td style={{ textAlign: 'center', fontWeight: 700 }}>{Number(r.utilization_pct || 0).toFixed(1)}%</td>
                    </tr>
                  ))}
                  {paginatedRows.length === 0 && (
                    <tr><td colSpan={11} style={{ textAlign: 'center', padding: '50px', color: 'var(--text-faint)' }}>No YTD records found for {filters.year}.</td></tr>
                  )}
                </tbody>
              </table>
            )}

            {tab === 'yoy' && (
              <table className="table-premium">
                <thead>
                  <tr>
                    <th>Year</th>
                    <th style={{ textAlign: 'center' }}>Total Req</th>
                    <th style={{ textAlign: 'center' }}>CAPEX</th>
                    <th style={{ textAlign: 'center' }}>OPEX</th>
                    <th style={{ textAlign: 'center' }}>Approved</th>
                    <th style={{ textAlign: 'center' }}>Pending</th>
                    <th style={{ textAlign: 'center' }}>Rejected</th>
                    <th style={{ textAlign: 'right' }}>Requested Value</th>
                    <th style={{ textAlign: 'right' }}>Approved Value</th>
                    <th style={{ textAlign: 'right' }}>Total Budgeted</th>
                    <th style={{ textAlign: 'right' }}>Consumed</th>
                    <th style={{ textAlign: 'center' }}>Util %</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedRows.map((r, idx) => (
                    <tr key={idx}>
                      <td style={{ fontWeight: 800, color: 'var(--primary)' }}>{r.year}</td>
                      <td style={{ textAlign: 'center', fontWeight: 700 }}>{r.total_requests}</td>
                      <td style={{ textAlign: 'center' }}>{r.capex_count}</td>
                      <td style={{ textAlign: 'center' }}>{r.opex_count}</td>
                      <td style={{ textAlign: 'center', color: 'var(--teal)', fontWeight: 600 }}>{r.approved_count}</td>
                      <td style={{ textAlign: 'center', color: 'var(--primary)', fontWeight: 600 }}>{r.pending_count}</td>
                      <td style={{ textAlign: 'center', color: 'var(--coral)', fontWeight: 600 }}>{r.rejected_count}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtINR(r.requested_amount)}</td>
                      <td style={{ textAlign: 'right' }}>{fmtINR(r.approved_amount)}</td>
                      <td style={{ textAlign: 'right' }}>{fmtINR(r.budgeted_amount)}</td>
                      <td style={{ textAlign: 'right' }}>{fmtINR(r.consumed_amount)}</td>
                      <td style={{ textAlign: 'center', fontWeight: 700 }}>{Number(r.utilization_pct || 0).toFixed(1)}%</td>
                    </tr>
                  ))}
                  {paginatedRows.length === 0 && (
                    <tr><td colSpan={12} style={{ textAlign: 'center', padding: '50px', color: 'var(--text-faint)' }}>No YoY comparison data found.</td></tr>
                  )}
                </tbody>
              </table>
            )}

            {tab === 'asset_wise' && (
              <table className="table-premium">
                <thead>
                  <tr>
                    <th>Sl No</th>
                    <th>Asset Group</th>
                    <th>Asset Type</th>
                    <th style={{ textAlign: 'center' }}>Total Req</th>
                    <th style={{ textAlign: 'center' }}>Approved</th>
                    <th style={{ textAlign: 'center' }}>Pending</th>
                    <th style={{ textAlign: 'center' }}>Rejected</th>
                    <th style={{ textAlign: 'right' }}>Requested Value</th>
                    <th style={{ textAlign: 'right' }}>Approved Value</th>
                    <th style={{ textAlign: 'right' }}>Budgeted</th>
                    <th style={{ textAlign: 'right' }}>Consumed</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedRows.map((r, idx) => (
                    <tr key={idx}>
                      <td>{((page - 1) * limit) + idx + 1}</td>
                      <td style={{ fontWeight: 600 }}>{r.asset_group}</td>
                      <td style={{ fontWeight: 700 }}>{r.asset_type}</td>
                      <td style={{ textAlign: 'center', fontWeight: 700 }}>{r.total_requests}</td>
                      <td style={{ textAlign: 'center', color: 'var(--teal)', fontWeight: 600 }}>{r.approved_count}</td>
                      <td style={{ textAlign: 'center', color: 'var(--primary)', fontWeight: 600 }}>{r.pending_count}</td>
                      <td style={{ textAlign: 'center', color: 'var(--coral)', fontWeight: 600 }}>{r.rejected_count}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtINR(r.requested_amount)}</td>
                      <td style={{ textAlign: 'right' }}>{fmtINR(r.approved_amount)}</td>
                      <td style={{ textAlign: 'right' }}>{fmtINR(r.budgeted_amount)}</td>
                      <td style={{ textAlign: 'right' }}>{fmtINR(r.consumed_amount)}</td>
                    </tr>
                  ))}
                  {paginatedRows.length === 0 && (
                    <tr><td colSpan={11} style={{ textAlign: 'center', padding: '50px', color: 'var(--text-faint)' }}>No asset-wise report records found.</td></tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Pagination */}
      {!loading && activeRows.length > limit && (
        <Pagination
          page={page}
          total={activeRows.length}
          limit={limit}
          onPageChange={setPage}
          onLimitChange={(l) => { setLimit(l); setPage(1); }}
          itemName="records"
          style={{ marginTop: '20px' }}
        />
      )}
    </div>
  );
}
