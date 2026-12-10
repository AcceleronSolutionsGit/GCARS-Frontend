import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/client';
import { useAuth } from '../contexts/AuthContext';
import toast from 'react-hot-toast';
import { MapPin, Building2, Package, IndianRupee, Upload, RotateCcw, Send, CheckCircle2, AlertTriangle } from 'lucide-react';

const INITIAL_FORM = {
  expected_date: '',
  request_type: 'CAPEX',
  budget_type: '1',
  asset_group: '',
  asset_type: '',
  loc_sbu: '',
  lcc_bfn: '',
  loc_id: '',
  loc_location: '',
  loc_plant: '',
  costcentre: '',
  manufacturer: '',
  asset_name: '',
  asset_description: '',
  asset_justification: '',
  procurement: 'new',
  asset_quantity: '1',
  amount_ext_gst: '',
  budget_allocation_id: '',
  vender_name1: '', sap_vender_code1: '',
  vender_name2: '', sap_vender_code2: '',
  vender_name3: '', sap_vender_code3: '',
  vender_name4: '', sap_vender_code4: '',
};

export default function NewLocationRequest() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState(INITIAL_FORM);
  const [files, setFiles] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  const [assetGroups, setAssetGroups] = useState([]);
  const [assetTypes, setAssetTypes] = useState([]);
  const [budgetTypes, setBudgetTypes] = useState([]);
  const [sbus, setSbus] = useState([]);
  const [bfuns, setBfuns] = useState([]);
  const [locations, setLocations] = useState([]);
  const [allocations, setAllocations] = useState([]);

  useEffect(() => {
    Promise.all([
      api.get('/masters/asset-groups'),
      api.get('/masters/budget-types'),
      api.get('/masters/sbu'),
      api.get('/masters/broad-functions'),
      api.get('/masters/locations'),
    ]).then(([ag, bt, sbuRes, bfunRes, locRes]) => {
      if (ag.data.success) setAssetGroups(ag.data.data || []);
      if (bt.data.success) setBudgetTypes(bt.data.data || []);
      if (sbuRes.data.success) setSbus(sbuRes.data.data || []);
      if (bfunRes.data.success) setBfuns(bfunRes.data.data || []);
      if (locRes.data.success) setLocations(locRes.data.data || []);
    }).catch(() => toast.error('Failed to load master lists'));
  }, []);

  useEffect(() => {
    if (!form.asset_group) {
      setAssetTypes([]);
      return;
    }
    api.get('/masters/asset-types', { params: { group_id: form.asset_group } })
      .then(r => { if (r.data.success) setAssetTypes(r.data.data || []); })
      .catch(() => {});
  }, [form.asset_group]);

  // Fetch matching budget allocations for the selected Location Request scope
  useEffect(() => {
    if (!form.loc_sbu && !form.lcc_bfn && !form.loc_id) {
      setAllocations([]);
      return;
    }
    const params = { year: new Date().getFullYear() };
    if (form.loc_sbu) params.loc_sbu = form.loc_sbu;
    if (form.lcc_bfn) params.loc_bfn = form.lcc_bfn;
    if (form.loc_id) params.loc_id = form.loc_id;
    if (form.asset_type) params.asset_type = form.asset_type;
    if (form.budget_type) params.budget_type = form.budget_type;

    api.get('/masters/allocations', { params })
      .then(r => {
        if (r.data.success) {
          const list = r.data.data || [];
          setAllocations(list);
          if (list.length > 0 && !form.budget_allocation_id) {
            setForm(prev => ({ ...prev, budget_allocation_id: String(list[0].id) }));
          }
        }
      })
      .catch(() => {});
  }, [form.loc_sbu, form.lcc_bfn, form.loc_id, form.asset_type, form.budget_type]);

  const handleLocationChange = (locId) => {
    const locObj = locations.find(l => String(l.id) === String(locId));
    setForm(prev => ({
      ...prev,
      loc_id: locId,
      loc_location: locObj?.loc_code || locObj?.location || '',
      loc_plant: locObj?.plant || '',
      budget_allocation_id: ''
    }));
  };

  const handleReset = () => {
    setForm(INITIAL_FORM);
    setFiles([]);
    setAssetTypes([]);
    setAllocations([]);
    toast.success('Location request form reset');
  };

  const selectedAlloc = allocations.find(a => String(a.id) === String(form.budget_allocation_id));
  const availBalance = selectedAlloc
    ? Number(selectedAlloc.budgeted_amount || 0) - Number(selectedAlloc.committed_amount || 0) - Number(selectedAlloc.budget_amount_consumed || 0)
    : null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.expected_date || !form.asset_group || !form.asset_type || !form.loc_sbu || !form.lcc_bfn || !form.loc_id) {
      toast.error('Please fill all required Location Scope and Asset Classification fields');
      return;
    }
    const isOpex = form.request_type === 'OPEX' || Number(form.budget_type) === 3;
    if (!form.asset_name || (!isOpex && (!form.amount_ext_gst || Number(form.amount_ext_gst) <= 0))) {
      toast.error(isOpex ? 'Please enter Asset Name' : 'Please enter Asset Name and a valid Amount');
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => {
        if (v !== '' && v !== null && v !== undefined) fd.append(k, v);
      });
      fd.append('is_loc_request', 'Y');
      files.forEach(f => fd.append('attachments', f));

      const { data } = await api.post('/requests', fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      if (data.success) {
        toast.success(`Location Request ${data.capex_no} submitted!`);
        navigate(`/requests/${data.id}`);
      } else {
        toast.error(data.message || 'Submission failed');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to submit location request');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="page-content fade-in" style={{ maxWidth: '1100px', margin: '0 auto' }}>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: '10px', margin: 0 }}>
            <MapPin size={26} color="var(--primary)" /> New Location Request
          </h1>
          <p style={{ color: 'var(--text-muted)', marginTop: '4px' }}>
            Raise a CAPEX/OPEX acquisition request on behalf of a specific SBU, Broad Function, Location &amp; Plant.
          </p>
        </div>
        <button type="button" className="btn btn-ghost" onClick={handleReset} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <RotateCcw size={16} /> Reset Form
        </button>
      </div>

      {/* My Details Card (matching legacy Generate Location Capex Request) */}
      <div className="card" style={{ padding: '20px 24px', marginBottom: '20px' }}>
        <h3 style={{ marginTop: 0, marginBottom: '16px', fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-primary)' }}>
          My Details
        </h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px 24px' }}>
          {[
            { label: 'Company Code', value: user?.compcode },
            { label: 'Designation', value: user?.desg },
            { label: 'Employee Code', value: user?.emp_no },
            { label: 'Supervisor Name', value: user?.supervisor_name },
            { label: 'Employee Name', value: user?.name || user?.username },
            { label: 'Territory', value: user?.territory },
            { label: 'Grade', value: user?.grade },
          ].map((item, idx) => (
            <div key={idx} style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              padding: '10px 14px', borderRadius: '10px',
              background: 'var(--bg-2)', border: '1px solid var(--border)'
            }}>
              <span style={{ fontSize: '12.5px', color: 'var(--text-muted)', fontWeight: 500 }}>{item.label}</span>
              <span style={{
                fontSize: '12px', fontWeight: 700, padding: '3px 10px', borderRadius: '999px',
                background: 'var(--primary-bg)', color: 'var(--primary)', border: '1px solid var(--primary-border)'
              }}>
                {item.value || '—'}
              </span>
            </div>
          ))}
        </div>
      </div>

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
        {/* 1. Target Location Scope */}
        <div className="card" style={{ padding: '24px' }}>
          <h3 style={{ marginTop: 0, marginBottom: '18px', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--primary)' }}>
            <Building2 size={18} /> Target Location Scope (Routes Budget &amp; Approval Matrix)
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
            <div className="form-group">
              <label className="form-label">Target SBU *</label>
              <select className="form-control" required value={form.loc_sbu} onChange={e => setForm({ ...form, loc_sbu: e.target.value, budget_allocation_id: '' })}>
                <option value="">— Select SBU —</option>
                {sbus.map(s => <option key={s.id} value={s.id}>{s.sbu_name}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Broad Function *</label>
              <select className="form-control" required value={form.lcc_bfn} onChange={e => setForm({ ...form, lcc_bfn: e.target.value, budget_allocation_id: '' })}>
                <option value="">— Select Broad Function —</option>
                {bfuns.map(b => <option key={b.id} value={b.id}>{b.b_func}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Target Location *</label>
              <select className="form-control" required value={form.loc_id} onChange={e => handleLocationChange(e.target.value)}>
                <option value="">— Select Location —</option>
                {locations.map(l => <option key={l.id} value={l.id}>{l.location} {l.loc_code ? `(${l.loc_code})` : ''}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Plant</label>
              <input className="form-control" value={form.loc_plant} onChange={e => setForm({ ...form, loc_plant: e.target.value })} placeholder="Auto-filled from location" />
            </div>
            <div className="form-group">
              <label className="form-label">Cost Centre *</label>
              <input className="form-control" required value={form.costcentre} onChange={e => setForm({ ...form, costcentre: e.target.value })} placeholder="e.g. 10010600" />
            </div>
          </div>
        </div>

        {/* 2. Asset & Budget Classification */}
        <div className="card" style={{ padding: '24px' }}>
          <h3 style={{ marginTop: 0, marginBottom: '18px', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--teal)' }}>
            <Package size={18} /> Asset Details &amp; Budget Allocation
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
            <div className="form-group">
              <label className="form-label">Required By Date *</label>
              <input type="date" className="form-control" required value={form.expected_date} onChange={e => setForm({ ...form, expected_date: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Budget Type *</label>
              <select className="form-control" required value={form.budget_type} onChange={e => {
                const val = e.target.value;
                const isOpexVal = Number(val) === 3;
                setForm({
                  ...form,
                  budget_type: val,
                  request_type: isOpexVal ? 'OPEX' : 'CAPEX',
                  budget_allocation_id: '',
                  ...(isOpexVal ? { amount_ext_gst: '' } : {})
                });
              }}>
                {budgetTypes.map(bt => <option key={bt.id} value={bt.id}>{bt.budget_type}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Asset Group *</label>
              <select className="form-control" required value={form.asset_group} onChange={e => setForm({ ...form, asset_group: e.target.value, asset_type: '' })}>
                <option value="">— Select Asset Group —</option>
                {assetGroups.map(ag => <option key={ag.id} value={ag.id}>{ag.name}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Asset Type *</label>
              <select className="form-control" required value={form.asset_type} onChange={e => setForm({ ...form, asset_type: e.target.value })}>
                <option value="">— Select Asset Type —</option>
                {assetTypes.map(at => <option key={at.id} value={at.id}>{at.asset_name}</option>)}
              </select>
            </div>
            {form.request_type !== 'OPEX' && Number(form.budget_type) !== 3 && (
              <div className="form-group" style={{ gridColumn: 'span 2' }}>
                <label className="form-label">Matching Budget Pool</label>
                <select className="form-control" value={form.budget_allocation_id} onChange={e => setForm({ ...form, budget_allocation_id: e.target.value })}>
                  <option value="">— Auto-match / None —</option>
                  {allocations.map(a => {
                    const avail = Number(a.budgeted_amount || 0) - Number(a.committed_amount || 0) - Number(a.budget_amount_consumed || 0);
                    return (
                      <option key={a.id} value={a.id}>
                        {a.entity_name || 'Global Pool'} · {a.asset_name || 'All Assets'} (Available: ₹{avail.toLocaleString('en-IN')})
                      </option>
                    );
                  })}
                </select>
              </div>
            )}
          </div>

          {form.request_type !== 'OPEX' && Number(form.budget_type) !== 3 && selectedAlloc && (
            <div style={{
              marginTop: '14px', padding: '12px 16px', borderRadius: '10px',
              background: availBalance < Number(form.amount_ext_gst || 0) ? 'rgba(239,68,68,0.08)' : 'rgba(34,197,94,0.08)',
              border: `1px solid ${availBalance < Number(form.amount_ext_gst || 0) ? 'rgba(239,68,68,0.3)' : 'rgba(34,197,94,0.3)'}`,
              display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13px'
            }}>
              {availBalance < Number(form.amount_ext_gst || 0) ? <AlertTriangle size={18} color="#ef4444" /> : <CheckCircle2 size={18} color="#22c55e" />}
              <div>
                Available Budget for selected scope: <strong>₹{availBalance.toLocaleString('en-IN')}</strong>
                {' '}(Allocated: ₹{Number(selectedAlloc.budgeted_amount).toLocaleString('en-IN')})
              </div>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginTop: '16px' }}>
            <div className="form-group">
              <label className="form-label">Asset Name *</label>
              <input className="form-control" required value={form.asset_name} onChange={e => setForm({ ...form, asset_name: e.target.value })} placeholder="e.g. Heavy Duty Air Compressor" />
            </div>
            <div className="form-group">
              <label className="form-label">Manufacturer *</label>
              <input className="form-control" required value={form.manufacturer} onChange={e => setForm({ ...form, manufacturer: e.target.value })} placeholder="e.g. Atlas Copco" />
            </div>
            <div className="form-group">
              <label className="form-label">Procurement Basis *</label>
              <select className="form-control" value={form.procurement} onChange={e => setForm({ ...form, procurement: e.target.value })}>
                <option value="new">New</option>
                <option value="replacement">Replacement</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Quantity *</label>
              <input type="number" min="1" className="form-control" required value={form.asset_quantity} onChange={e => setForm({ ...form, asset_quantity: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">
                Total Amount (Excl. GST, ₹){form.request_type !== 'OPEX' && Number(form.budget_type) !== 3 && ' *'}
              </label>
              <input
                type="number"
                min="1"
                step="0.01"
                className="form-control"
                required={form.request_type !== 'OPEX' && Number(form.budget_type) !== 3}
                disabled={form.request_type === 'OPEX' || Number(form.budget_type) === 3}
                value={form.request_type === 'OPEX' || Number(form.budget_type) === 3 ? '' : form.amount_ext_gst}
                onChange={e => setForm({ ...form, amount_ext_gst: e.target.value })}
                placeholder={form.request_type === 'OPEX' || Number(form.budget_type) === 3 ? 'Not applicable for OPEX' : '0.00'}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginTop: '16px' }}>
            <div className="form-group">
              <label className="form-label">Description / Technical Specifications *</label>
              <textarea rows={3} className="form-control" required value={form.asset_description} onChange={e => setForm({ ...form, asset_description: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Business Justification *</label>
              <textarea rows={3} className="form-control" required value={form.asset_justification} onChange={e => setForm({ ...form, asset_justification: e.target.value })} />
            </div>
          </div>
        </div>

        {/* 3. Vendors & Quotation */}
        <div className="card" style={{ padding: '24px' }}>
          <h3 style={{ marginTop: 0, marginBottom: '18px', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            <IndianRupee size={18} /> Proposed Vendors &amp; Quotations
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
            {[1, 2, 3, 4].map(n => (
              <div key={n} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '8px', padding: '10px', borderRadius: '10px', background: 'var(--bg-2)' }}>
                <input
                  className="form-control"
                  placeholder={n === 1 ? 'Preferred Vendor Name *' : `Alternate Vendor ${n}`}
                  required={n === 1}
                  value={form[`vender_name${n}`]}
                  onChange={e => setForm({ ...form, [`vender_name${n}`]: e.target.value })}
                />
                <input
                  className="form-control"
                  placeholder="SAP Code"
                  value={form[`sap_vender_code${n}`]}
                  onChange={e => setForm({ ...form, [`sap_vender_code${n}`]: e.target.value })}
                />
              </div>
            ))}
          </div>

          <div className="form-group" style={{ marginTop: '18px' }}>
            <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Upload size={15} /> Supporting Quotations / Documents (PDF, Excel, Images)
            </label>
            <input type="file" multiple className="form-control" onChange={e => setFiles(Array.from(e.target.files || []))} />
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
          <button type="button" className="btn btn-ghost" onClick={handleReset}>Reset Form</button>
          <button type="submit" className="btn btn-primary" disabled={submitting} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 24px' }}>
            <Send size={16} /> {submitting ? 'Submitting...' : 'Submit Location Request'}
          </button>
        </div>
      </form>
    </div>
  );
}
