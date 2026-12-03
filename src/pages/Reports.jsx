import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/client';
import toast from 'react-hot-toast';
import { TableSkeleton } from '../components/common/Skeleton';
import Pagination from '../components/common/Pagination';
import {
  BarChart3,
  FileText,
  Building2,
  Settings,
  Clock,
  CheckCircle2,
  XCircle,
  Download,
  Search,
  ChevronRight,
  IndianRupee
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

export default function Reports() {
  const navigate = useNavigate();
  const [tab, setTab] = useState('list');
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({
    status: '',
    year: String(new Date().getFullYear()),
    request_type: '',
    search: ''
  });
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);

  const fetchReports = useCallback(async (overrideFilters) => {
    setLoading(true);
    try {
      const activeFilters = overrideFilters || filters;
      const params = new URLSearchParams(activeFilters).toString();
      const { data } = await api.get(`/reports/all-requests?${params}`);
      if (data.success) {
        const rows = data.data || [];
        setRequests(rows);
        setPage(1);
        return rows;
      }
      return [];
    } catch {
      toast.error('Failed to load reports');
      return [];
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  const f = (k) => (e) => setFilters(prev => ({ ...prev, [k]: e.target.value }));

  const exportRowsToCSV = (rowsToExport, yearLabel) => {
    if (!rowsToExport || !rowsToExport.length) {
      toast.error('No data to export for the selected filters');
      return;
    }
    const headers = Object.keys(rowsToExport[0]);
    const escapeVal = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const csv = '\uFEFF' + [
      headers.map(escapeVal).join(','),
      ...rowsToExport.map(r => headers.map(h => escapeVal(r[h])).join(','))
    ].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gcars_report_${yearLabel || 'all'}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success(`Exported ${rowsToExport.length} records to CSV!`);
  };

  const exportCSV = () => exportRowsToCSV(requests, filters.year);

  const handleFullExport = async () => {
    const exportFilters = { ...filters, status: '', request_type: '' };
    setFilters(exportFilters);
    setTab('list');
    const rows = await fetchReports(exportFilters);
    exportRowsToCSV(rows, exportFilters.year);
  };

  const summaryMetrics = useMemo(() => {
    const totalCount = requests.length;
    const totalAmount = requests.reduce((s, r) => s + Number(r.amount_ext_gst || 0), 0);
    const approvedCount = requests.filter(r => APPROVED_STATUSES.includes(r.status)).length;
    const pendingCount = requests.filter(r => PENDING_STATUSES.includes(r.status)).length;
    const rejectedCount = requests.filter(r => REJECTED_STATUSES.includes(r.status)).length;
    return { totalCount, totalAmount, approvedCount, pendingCount, rejectedCount };
  }, [requests]);

  const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
  const currentYear = new Date().getFullYear();
  const yearOptions = [currentYear + 1, currentYear, currentYear - 1, currentYear - 2, currentYear - 3, currentYear - 4];

  return (
    <div className="page-content fade-in">
      <div className="page-header">
        <div>
          <div className="kicker">Analytics & Reporting</div>
          <h1 className="page-title">Reports</h1>
          <p className="page-subtitle">CAPEX / OPEX request analytics, status breakdown, and CSV export</p>
        </div>
        <div className="page-actions">
          <button className="btn btn-primary" onClick={exportCSV} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Download size={16} /> Export CSV ({requests.length})
          </button>
        </div>
      </div>

      {/* Live KPI Summary Strip */}
      <div className="stat-grid" style={{ marginBottom: '20px' }}>
        <div className="stat-card blue" style={{ cursor: 'pointer' }} onClick={() => { setFilters(p => ({ ...p, status: '', request_type: '' })); setTab('list'); }}>
          <div className="stat-icon blue"><FileText size={20} /></div>
          <div className="stat-value">{summaryMetrics.totalCount.toLocaleString('en-IN')}</div>
          <div className="stat-label">Matching Requests ({filters.year === 'all' ? 'All Years' : `FY ${filters.year}`})</div>
        </div>
        <div className="stat-card teal" style={{ cursor: 'pointer' }} onClick={() => { setFilters(p => ({ ...p, status: 'Approved' })); setTab('list'); }}>
          <div className="stat-icon teal"><CheckCircle2 size={20} /></div>
          <div className="stat-value">{summaryMetrics.approvedCount.toLocaleString('en-IN')}</div>
          <div className="stat-label">Approved / Sanctioned</div>
        </div>
        <div className="stat-card amber" style={{ cursor: 'pointer' }} onClick={() => { setFilters(p => ({ ...p, status: 'Pending' })); setTab('list'); }}>
          <div className="stat-icon amber"><Clock size={20} /></div>
          <div className="stat-value">{summaryMetrics.pendingCount.toLocaleString('en-IN')}</div>
          <div className="stat-label">Pending / In Progress</div>
        </div>
        <div className="stat-card purple">
          <div className="stat-icon purple"><IndianRupee size={20} /></div>
          <div className="stat-value">{fmt(summaryMetrics.totalAmount)}</div>
          <div className="stat-label">Total Value</div>
        </div>
      </div>

      <div className="tabs">
        <button className={`tab-btn ${tab === 'list' ? 'active' : ''}`} onClick={() => setTab('list')} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <FileText size={16} /> Request Register ({requests.length})
        </button>
        <button className={`tab-btn ${tab === 'summary' ? 'active' : ''}`} onClick={() => setTab('summary')} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <BarChart3 size={16} /> Report Presets
        </button>
      </div>

      {tab === 'summary' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '16px' }}>
          {[
            { title: 'CAPEX Report', desc: 'Capital expenditure requests, approvals, and budget utilization', icon: <Building2 size={24} />, action: () => { setFilters(p => ({ ...p, request_type: 'CAPEX', status: '' })); setTab('list'); } },
            { title: 'OPEX Report', desc: 'Operational expenditure requests including bulk pre-approvals', icon: <Settings size={24} />, action: () => { setFilters(p => ({ ...p, request_type: 'OPEX', status: '' })); setTab('list'); } },
            { title: 'Pending Requests', desc: 'All requests currently awaiting approval at any level', icon: <Clock size={24} />, action: () => { setFilters(p => ({ ...p, status: 'Pending', request_type: '' })); setTab('list'); } },
            { title: 'Approved Requests', desc: 'Successfully approved, PO-created, and sanctioned requests', icon: <CheckCircle2 size={24} />, action: () => { setFilters(p => ({ ...p, status: 'Approved', request_type: '' })); setTab('list'); } },
            { title: 'Rejected Requests', desc: 'Rejected and failed requests with remarks', icon: <XCircle size={24} />, action: () => { setFilters(p => ({ ...p, status: 'Rejected', request_type: '' })); setTab('list'); } },
            { title: 'Full Year CSV Export', desc: 'Download complete CSV report for the selected year', icon: <Download size={24} />, action: handleFullExport },
          ].map((r, i) => (
            <div
              key={i}
              className="card report-card"
              style={{ cursor: 'pointer', transition: 'all 0.2s', position: 'relative', overflow: 'hidden' }}
              onClick={r.action}
              onMouseEnter={e => e.currentTarget.style.borderColor = 'var(--primary)'}
              onMouseLeave={e => e.currentTarget.style.borderColor = ''}
            >
              <div style={{ padding: '12px', background: 'var(--bg-2)', borderRadius: '12px', width: 'max-content', marginBottom: '16px', color: 'var(--primary)' }}>{r.icon}</div>
              <h3 style={{ marginBottom: '6px', fontSize: '16px' }}>{r.title}</h3>
              <p style={{ fontSize: '13px', color: 'var(--text-faint)' }}>{r.desc}</p>
              <div style={{ position: 'absolute', right: '16px', bottom: '16px', opacity: 0.2 }}><ChevronRight size={18} /></div>
            </div>
          ))}
        </div>
      )}

      {tab === 'list' && (
        <>
          <div className="filter-bar">
            <input
              className="search-input"
              placeholder="Search by CAPEX No., asset, or requester…"
              value={filters.search}
              onChange={f('search')}
            />
            <select className="form-control" value={filters.status} onChange={f('status')} style={{ width: '150px' }}>
              <option value="">All Statuses</option>
              <option value="Initiated">Initiated</option>
              <option value="Pending">Pending / In Progress</option>
              <option value="Approved">Approved / Sanctioned</option>
              <option value="Rejected">Rejected / Failed</option>
            </select>
            <select className="form-control" value={filters.request_type} onChange={f('request_type')} style={{ width: '130px' }}>
              <option value="">All Types</option>
              <option value="CAPEX">CAPEX</option>
              <option value="OPEX">OPEX</option>
            </select>
            <select className="form-control" value={filters.year} onChange={f('year')} style={{ width: '130px' }}>
              <option value="all">All Years</option>
              {yearOptions.map(y => <option key={y} value={String(y)}>{y}</option>)}
            </select>
            <button className="btn btn-primary" onClick={() => fetchReports()} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Search size={16} /> Refresh
            </button>
            <button className="btn btn-ghost" onClick={() => setFilters({ status: '', year: String(currentYear), request_type: '', search: '' })}>
              Reset
            </button>
          </div>

          {loading ? (
            <TableSkeleton rows={10} cols={9} />
          ) : (
            <div className="card" style={{ padding: 0 }}>
              <div className="table-wrapper horizontal-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>CAPEX No.</th>
                      <th>Requester</th>
                      <th>SBU</th>
                      <th>Asset</th>
                      <th>Type</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Aging</th>
                      <th>SAP / Asset No.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {requests.slice((page - 1) * limit, page * limit).map((r, i) => (
                      <tr key={r.id || r.capex_no || i} style={{ cursor: r.id ? 'pointer' : 'default' }} onClick={() => r.id && navigate(`/requests/${r.id}`)}>
                        <td style={{ fontFamily: 'var(--font-display)', fontSize: '12.5px', color: 'var(--blue-xl)', fontWeight: 600 }}>{r.capex_no}</td>
                        <td>
                          <div style={{ fontWeight: 500, fontSize: '13px' }}>{r.requester_name || '—'}</div>
                          <div style={{ fontSize: '11px', color: 'var(--muted)' }}>{r.grade || ''}</div>
                        </td>
                        <td style={{ fontSize: '12.5px', color: 'var(--muted)' }}>{r.sbu || r.target_sbu || '—'}</td>
                        <td style={{ maxWidth: '180px' }}>
                          <div style={{ fontWeight: 500, fontSize: '13px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.asset_name || '—'}</div>
                          <div style={{ fontSize: '11px', color: 'var(--muted)' }}>{[r.asset_type, r.asset_group].filter(Boolean).join(' · ') || '—'}</div>
                        </td>
                        <td>
                          <span className={`badge ${r.request_type === 'OPEX' ? 'badge-teal' : 'badge-info'}`}>{r.request_type || 'CAPEX'}</span>
                        </td>
                        <td style={{ fontWeight: 600, fontSize: '13px' }}>{fmt(r.amount_ext_gst)}</td>
                        <td>
                          <span className={`badge ${getStatusBadgeClass(r.status)}`}>
                            {r.status || 'Initiated'}
                          </span>
                        </td>
                        <td style={{ fontSize: '12.5px', color: 'var(--muted)' }}>
                          <span style={{ color: r.aging_days > 7 ? 'var(--coral)' : 'inherit' }}>{Math.max(0, Number(r.aging_days || 0))}d</span>
                        </td>
                        <td>
                          {r.asset_no ? (
                            <span className="badge badge-teal" style={{ fontSize: '10.5px' }}>{r.asset_no}</span>
                          ) : r.sap_status ? (
                            <span className="badge badge-teal" style={{ fontSize: '10px' }}>{r.sap_status.toUpperCase()}</span>
                          ) : (
                            <span style={{ fontSize: '11px', color: 'var(--text-faint)' }}>—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                    {!loading && requests.length === 0 && (
                      <tr>
                        <td colSpan={9} style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--muted)' }}>
                          No requests match the current filters. Try switching Year to <strong>All Years</strong> or clicking <strong>Reset</strong>.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              {requests.length > 0 && (
                <>
                  <div style={{ padding: '12px 16px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', color: 'var(--muted)' }}>
                    <span>{requests.length.toLocaleString('en-IN')} total records</span>
                    <span>Total Value: <strong>{fmt(summaryMetrics.totalAmount)}</strong></span>
                  </div>
                  <Pagination
                    page={page}
                    total={requests.length}
                    limit={limit}
                    onPageChange={setPage}
                    onLimitChange={(l) => { setLimit(l); setPage(1); }}
                    itemName="requests"
                    style={{ padding: '16px 20px', borderTop: '1px solid var(--border)' }}
                  />
                </>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
