import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import api from '../api/client';
import toast from 'react-hot-toast';
import { Skeleton } from '../components/common/Skeleton';
import { Plus, Trash2, ChevronLeft, Save } from 'lucide-react';

export default function MappingForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEdit = Boolean(id);

  const [form, setForm] = useState({
    id: id ? Number(id) : undefined,
    asset_group: '',
    asset_type: '',
    rows: [{ sbu: ['All'], b_fun: ['All'], owner_id: '' }]
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Master Data
  const [assetTypes, setAssetTypes] = useState([]);
  const [assetGroups, setAssetGroups] = useState([]);
  const [broadFunctions, setBroadFunctions] = useState([]);
  const [owners, setOwners] = useState([]);
  const [sbus, setSbus] = useState([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [at, ag, bf, ow, sb] = await Promise.all([
        api.get('/superadmin/asset-types'),
        api.get('/superadmin/asset-groups'),
        api.get('/superadmin/broad-functions', { params: { all: true } }),
        api.get('/superadmin/broad-function-heads'),
        api.get('/masters/sbu')
      ]);
      const atList = at.data.data || [];
      const sbList = sb.data.data || [];
      setAssetTypes(atList);
      setAssetGroups(ag.data.data || []);
      setBroadFunctions(bf.data.data || []);
      setOwners(ow.data.data || []);
      setSbus(sbList);

      if (isEdit) {
        const { data: mData } = await api.get(`/superadmin/workflow-matrix/${id}`);
        if (mData.success && mData.data) {
          const normalizedRows = (mData.data.rows && mData.data.rows.length > 0)
            ? mData.data.rows.map(r => ({
                sbu: Array.isArray(r.sbu) && r.sbu.length ? r.sbu : ['All'],
                b_fun: Array.isArray(r.b_fun) && r.b_fun.length ? r.b_fun.map(String) : ['All'],
                owner_id: r.owner_id ? String(r.owner_id) : ''
              }))
            : [{ sbu: ['All'], b_fun: ['All'], owner_id: '' }];

          setForm({
            id: mData.data.id || Number(id),
            asset_group: mData.data.asset_group || '',
            asset_type: mData.data.asset_type || '',
            rows: normalizedRows
          });
        }
      }
    } catch (err) {
      toast.error('Failed to load Budget Mapping master data');
    } finally {
      setLoading(false);
    }
  }, [id, isEdit]);

  useEffect(() => { loadData(); }, [loadData]);

  const filteredAssetTypes = useMemo(() => {
    if (!form.asset_group) return assetTypes;
    return assetTypes.filter(t => String(t.group_id ?? t.asset_group) === String(form.asset_group));
  }, [assetTypes, form.asset_group]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.asset_group || !form.asset_type) {
      return toast.error('Please select both Asset Group and Asset Type');
    }

    const validRows = form.rows.filter(r => r.sbu.length > 0 && r.b_fun.length > 0 && r.owner_id);
    if (validRows.length === 0) {
      return toast.error('Please select a Budget Owner for at least one routing rule');
    }

    setSaving(true);
    try {
      const payload = {
        id: isEdit ? Number(id) : form.id,
        asset_group: Number(form.asset_group),
        asset_type: Number(form.asset_type),
        rows: validRows
      };
      await api.post('/superadmin/workflow-matrix', payload);
      toast.success(isEdit ? 'Budget Matrix updated successfully' : 'Budget Matrix created successfully');
      navigate('/budget-mapping');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save Budget Matrix');
    } finally {
      setSaving(false);
    }
  };

  const handleAssetGroupChange = (groupId) => {
    setForm(prev => {
      const currentType = assetTypes.find(x => String(x.id) === String(prev.asset_type));
      const keepType = currentType && (!groupId || String(currentType.group_id ?? currentType.asset_group) === String(groupId));
      return {
        ...prev,
        asset_group: groupId,
        asset_type: keepType ? prev.asset_type : ''
      };
    });
  };

  const handleAssetTypeChange = (typeId) => {
    const at = assetTypes.find(x => String(x.id) === String(typeId));
    setForm(prev => ({
      ...prev,
      asset_type: typeId,
      asset_group: at ? (at.group_id ?? at.asset_group) : prev.asset_group
    }));
  };

  const addRow = () => {
    setForm(prev => ({
      ...prev,
      rows: [...prev.rows, { sbu: ['All'], b_fun: ['All'], owner_id: '' }]
    }));
  };

  const removeRow = (index) => {
    setForm(prev => {
      const newRows = [...prev.rows];
      newRows.splice(index, 1);
      if (newRows.length === 0) newRows.push({ sbu: ['All'], b_fun: ['All'], owner_id: '' });
      return { ...prev, rows: newRows };
    });
  };

  const updateRow = (index, field, value) => {
    setForm(prev => {
      const newRows = [...prev.rows];
      newRows[index] = { ...newRows[index], [field]: value };
      return { ...prev, rows: newRows };
    });
  };

  const addItemToRow = (index, field, value) => {
    const valStr = String(value);
    setForm(prev => {
      const newRows = [...prev.rows];
      let current = [...(newRows[index][field] || [])];
      if (valStr === 'All') {
        current = ['All'];
      } else {
        current = current.filter(x => x !== 'All');
        if (!current.includes(valStr)) current.push(valStr);
      }
      newRows[index] = { ...newRows[index], [field]: current };
      return { ...prev, rows: newRows };
    });
  };

  const removeItemFromRow = (index, field, value) => {
    setForm(prev => {
      const newRows = [...prev.rows];
      const filtered = (newRows[index][field] || []).filter(x => x !== String(value));
      newRows[index] = { ...newRows[index], [field]: filtered.length ? filtered : ['All'] };
      return { ...prev, rows: newRows };
    });
  };

  const handleReset = () => {
    setForm({
      id: isEdit ? Number(id) : undefined,
      asset_group: '',
      asset_type: '',
      rows: [{ sbu: ['All'], b_fun: ['All'], owner_id: '' }]
    });
    toast.success('Form reset');
  };

  const resolveSbuLabel = (val) => {
    if (val === 'All') return 'All SBUs';
    const byId = sbus.find(s => String(s.id) === String(val));
    if (byId) return byId.sbu_name;
    return val;
  };

  if (loading) return <div className="page-content"><div className="card"><Skeleton rows={10} /></div></div>;

  return (
    <div className="page-content fade-in">
      <div className="page-header" style={{ marginBottom: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button type="button" className="btn btn-ghost btn-icon" onClick={() => navigate('/budget-mapping')}>
            <ChevronLeft size={22} />
          </button>
          <div>
            <div className="kicker">
              <Link to="/budget-mapping" style={{ color: 'inherit', textDecoration: 'none' }}>Budget Mapping Console</Link> / {isEdit ? 'Edit Rule' : 'New Rule'}
            </div>
            <h1 className="page-title">{isEdit ? 'Edit Budget Determination Matrix' : 'Create Budget Determination Matrix'}</h1>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="card" style={{ padding: '28px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '24px', marginBottom: '28px' }}>
          <div className="form-group">
            <label className="form-label">Asset Group <span style={{ color: 'var(--coral)' }}>*</span></label>
            <select
              className="form-control"
              value={form.asset_group || ''}
              onChange={(e) => handleAssetGroupChange(e.target.value)}
              required
            >
              <option value="">Select Asset Group...</option>
              {assetGroups.map(ag => <option key={ag.id} value={ag.id}>{ag.name}</option>)}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">Asset Type <span style={{ color: 'var(--coral)' }}>*</span></label>
            <select
              className="form-control"
              value={form.asset_type || ''}
              onChange={(e) => handleAssetTypeChange(e.target.value)}
              required
            >
              <option value="">Select Asset Type...</option>
              {filteredAssetTypes.map(at => (
                <option key={at.id} value={at.id}>{at.name || at.asset_name} {at.group_name ? `(${at.group_name})` : ''}</option>
              ))}
            </select>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
          <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>
            Approval Routing Combinations ({form.rows.length})
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={addRow} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Plus size={15} /> Add Rule Row
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {form.rows.map((row, index) => (
            <div
              key={index}
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr 1fr auto',
                gap: '16px',
                alignItems: 'flex-start',
                padding: '16px',
                background: 'var(--bg-2)',
                border: '1px solid var(--border)',
                borderRadius: '10px'
              }}
            >
              {/* SBU Multi-Select */}
              <div>
                <label className="form-label">Applicable SBU <span style={{ color: 'var(--coral)' }}>*</span></label>
                <div style={{ border: '1px solid var(--border)', borderRadius: '8px', padding: '8px', minHeight: '42px', display: 'flex', flexWrap: 'wrap', gap: '6px', background: 'var(--bg-card)' }}>
                  {row.sbu.map(s => (
                    <span key={s} className="badge badge-info" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}>
                      {resolveSbuLabel(s)}
                      <span style={{ cursor: 'pointer', fontWeight: 800 }} onClick={() => removeItemFromRow(index, 'sbu', s)}>×</span>
                    </span>
                  ))}
                  <select
                    className="form-control"
                    style={{ border: 'none', background: 'transparent', height: '28px', padding: '0 4px', fontSize: '12.5px', minWidth: '130px', flex: 1 }}
                    value=""
                    onChange={e => e.target.value && addItemToRow(index, 'sbu', e.target.value)}
                  >
                    <option value="">+ Add SBU...</option>
                    {!row.sbu.includes('All') && <option value="All">All SBUs</option>}
                    {sbus
                      .filter(s => !row.sbu.includes(s.sbu_name) && !row.sbu.includes(String(s.id)))
                      .map(s => <option key={s.id} value={s.sbu_name}>{s.sbu_name}</option>)}
                  </select>
                </div>
              </div>

              {/* Broad Function Multi-Select */}
              <div>
                <label className="form-label">Broad Function <span style={{ color: 'var(--coral)' }}>*</span></label>
                <div style={{ border: '1px solid var(--border)', borderRadius: '8px', padding: '8px', minHeight: '42px', display: 'flex', flexWrap: 'wrap', gap: '6px', background: 'var(--bg-card)' }}>
                  {row.b_fun.map(f => (
                    <span key={f} className="badge badge-teal" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}>
                      {f === 'All' ? 'All Functions' : (broadFunctions.find(x => String(x.id) === String(f))?.name || f)}
                      <span style={{ cursor: 'pointer', fontWeight: 800 }} onClick={() => removeItemFromRow(index, 'b_fun', f)}>×</span>
                    </span>
                  ))}
                  <select
                    className="form-control"
                    style={{ border: 'none', background: 'transparent', height: '28px', padding: '0 4px', fontSize: '12.5px', minWidth: '130px', flex: 1 }}
                    value=""
                    onChange={e => e.target.value && addItemToRow(index, 'b_fun', e.target.value)}
                  >
                    <option value="">+ Add Function...</option>
                    {!row.b_fun.includes('All') && <option value="All">All Functions</option>}
                    {broadFunctions
                      .filter(bf => !row.b_fun.includes(String(bf.id)))
                      .map(bf => <option key={bf.id} value={bf.id}>{bf.name}</option>)}
                  </select>
                </div>
              </div>

              {/* Budget Owner Select */}
              <div>
                <label className="form-label">Designated Budget Owner <span style={{ color: 'var(--coral)' }}>*</span></label>
                <select
                  className="form-control"
                  value={row.owner_id || ''}
                  onChange={(e) => updateRow(index, 'owner_id', e.target.value)}
                  style={{ height: '42px' }}
                  required
                >
                  <option value="">Select Budget Owner...</option>
                  {owners.map(o => (
                    <option key={o.id} value={o.id}>
                      {o.head}{o.emp_name ? ` — ${o.emp_name} (${o.emp_no})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Row Actions */}
              <div style={{ display: 'flex', gap: '8px', paddingTop: '28px' }}>
                {form.rows.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    style={{ color: 'var(--coral)' }}
                    onClick={() => removeRow(index)}
                    title="Remove row"
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div style={{ marginTop: '32px', paddingTop: '20px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
          <button type="button" className="btn btn-ghost" onClick={() => navigate('/budget-mapping')}>
            Cancel
          </button>
          {!isEdit && (
            <button type="button" className="btn btn-ghost" style={{ border: '1px solid var(--border)' }} onClick={handleReset}>
              Reset
            </button>
          )}
          <button type="submit" className="btn btn-primary btn-lg" disabled={saving} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Save size={18} /> {saving ? 'Saving...' : (isEdit ? 'Save Mapping Changes' : 'Create Mapping Rule')}
          </button>
        </div>
      </form>
    </div>
  );
}
