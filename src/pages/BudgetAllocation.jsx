import { useState, useEffect, useCallback, useMemo } from 'react';
import * as XLSX from 'xlsx';
import api from '../api/client';
import { useAuth } from '../contexts/AuthContext';
import toast from 'react-hot-toast';
import { TableSkeleton } from '../components/common/Skeleton';
import { SearchableSelect } from '../components/common/SearchableSelect';
import {
  Wallet,
  Activity,
  Search,
  Plus,
  Edit,
  Trash2,
  X,
  ShieldCheck,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Upload,
  Download,
  FileSpreadsheet
} from 'lucide-react';

// RFC-4180 aware single-line CSV/TSV splitter
function splitCsvLine(line, delimiter = ',') {
  const result = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

const HEADER_ALIASES = {
  sbu: 'sbu',
  sbu_name: 'sbu',
  sbu_id: 'sbu',
  broad_function: 'broad_function',
  b_func: 'broad_function',
  function: 'broad_function',
  department: 'broad_function',
  bfun_id: 'broad_function',
  location: 'location',
  loc: 'location',
  loc_code: 'location',
  loc_id: 'location',
  asset_group: 'asset_group',
  category: 'asset_group',
  group: 'asset_group',
  asset_type: 'asset_type',
  asset: 'asset_type',
  budget_type: 'budget_type',
  type: 'budget_type',
  year: 'year',
  fiscal_year: 'year',
  budgeted_amount: 'budgeted_amount',
  amount: 'budgeted_amount',
  allocated_amount: 'budgeted_amount',
  budget: 'budgeted_amount',
  description: 'description',
  remarks: 'description',
  remark: 'description'
};

export default function BudgetAllocation() {
  const { isBudgetOwner } = useAuth();
  const [allocations, setAllocations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('entities'); // 'entities' (Budget Entity List) | 'budgets' (Budget List)
  const [selectedEntity, setSelectedEntity] = useState(null); // { id, entity_name } when drilled in from Allocate Budget
  const [entityList, setEntityList] = useState([]);
  const [entityLoading, setEntityLoading] = useState(false);
  const [entitySearch, setEntitySearch] = useState('');
  const [entityModal, setEntityModal] = useState(null); // { mode: 'add' | 'edit', id?: number }
  const [entityForm, setEntityForm] = useState({ entity_name: '', sbu_id: '', b_fun_id: '', loc_id: '' });
  const [modal, setModal] = useState(null); // { mode: 'add' | 'edit', id?: number }
  const [bulkModal, setBulkModal] = useState(false);
  const [uploadYear, setUploadYear] = useState(new Date().getFullYear());
  const [overrideYear, setOverrideYear] = useState(false);
  const [copyYearModal, setCopyYearModal] = useState(false);
  const [copySourceYear, setCopySourceYear] = useState(new Date().getFullYear());
  const [copyTargetYear, setCopyTargetYear] = useState(new Date().getFullYear() + 1);
  const [copyAdjPct, setCopyAdjPct] = useState('0');
  const [copyingYear, setCopyingYear] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [csvRows, setCsvRows] = useState([]);
  const [csvError, setCsvError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState(null);

  const [yearFilter, setYearFilter] = useState(new Date().getFullYear());
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const limit = 20;

  useEffect(() => { setPage(1); }, [yearFilter, searchTerm, groupFilter, typeFilter]);
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchTerm), 400);
    return () => clearTimeout(t);
  }, [searchTerm]);

  const [sysSettings, setSysSettings] = useState({});
  const [settingLoading, setSettingLoading] = useState(false);

  const loadSettings = useCallback(async () => {
    if (!isBudgetOwner()) return;
    setSettingLoading(true);
    try {
      const { data } = await api.get('/superadmin/settings');
      if (data.success) setSysSettings(data.settings);
    } catch { } finally { setSettingLoading(false); }
  }, [isBudgetOwner]);

  const saveSetting = async (key, val) => {
    try {
      const { data } = await api.post('/superadmin/settings', { key, value: val });
      if (data.success) {
        setSysSettings(s => ({ ...s, [key]: val }));
        toast.success(`IT Review ${val ? 'Enabled' : 'Disabled'}`);
      }
    } catch { toast.error('Failed to update setting'); }
  };

  // Master Data
  const [entities, setEntities] = useState([]);
  const [assetGroups, setAssetGroups] = useState([]);
  const [assetTypes, setAssetTypes] = useState([]);
  const [budgetTypes, setBudgetTypes] = useState([]);
  const [sbus, setSbus] = useState([]);
  const [functions, setFunctions] = useState([]);
  const [locations, setLocations] = useState([]);

  const [form, setForm] = useState({
    budget_entity: '',
    sbu_id: '',
    bfun_id: '',
    loc_id: '',
    asset_group: '',
    asset_type: '',
    budget_type: '',
    budgeted_amount: '',
    description: '',
    year: new Date().getFullYear(),
    status: 'Active'
  });

  const fetchEntities = useCallback(async (searchVal = '') => {
    setEntityLoading(true);
    try {
      const p = new URLSearchParams({ include_all: '1', search: searchVal.trim() }).toString();
      const { data } = await api.get(`/superadmin/budget-entities?${p}`);
      if (data.success) setEntityList(data.data || []);
    } catch {
      toast.error('Failed to load Budget Entity List');
    } finally {
      setEntityLoading(false);
    }
  }, []);

  const fetchAllocations = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams({
        year: yearFilter,
        page,
        limit,
        search: debouncedSearch.trim(),
        asset_group: groupFilter,
        budget_type: typeFilter,
        ...(selectedEntity?.id ? { budget_entity: selectedEntity.id } : {})
      }).toString();
      const { data } = await api.get(`/superadmin/allocations?${p}`);
      if (data.success) {
        setAllocations(data.data);
        setTotal(data.total || 0);
      }
    } catch {
      toast.error('Failed to sync Budget List');
    } finally {
      setLoading(false);
    }
  }, [yearFilter, page, debouncedSearch, groupFilter, typeFilter, selectedEntity]);

  useEffect(() => {
    const loadMasters = async () => {
      try {
        const [entRes, groupRes, btRes, atRes, sbuRes, funRes, locRes] = await Promise.all([
          api.get('/superadmin/budget-entities'),
          api.get('/masters/asset-groups'),
          api.get('/masters/budget-types'),
          api.get('/masters/asset-types'),
          api.get('/masters/sbu'),
          api.get('/masters/broad-functions'),
          api.get('/masters/locations')
        ]);

        if (entRes.data.success) setEntities(entRes.data.data);
        if (groupRes.data.success) setAssetGroups(groupRes.data.data || []);
        if (btRes.data.data) setBudgetTypes(btRes.data.data);
        if (atRes.data.data) setAssetTypes(atRes.data.data);
        if (sbuRes.data.success) setSbus(sbuRes.data.data);
        if (funRes.data.success) setFunctions(funRes.data.data);
        if (locRes.data.success) setLocations(locRes.data.data);
      } catch {
        toast.error('Master data failed to load');
      }
    };
    loadMasters();
  }, []);

  useEffect(() => {
    fetchAllocations();
    fetchEntities(entitySearch);
    loadSettings();
  }, [fetchAllocations, fetchEntities, loadSettings]);

  useEffect(() => {
    const t = setTimeout(() => fetchEntities(entitySearch), 300);
    return () => clearTimeout(t);
  }, [entitySearch, fetchEntities]);

  const computeEntityName = (sbuId, bfunId, locId) => {
    const parts = [];
    const s = sbus.find(x => String(x.id) === String(sbuId));
    const f = functions.find(x => String(x.id) === String(bfunId));
    const l = locations.find(x => String(x.id) === String(locId));
    if (s?.sbu_name) parts.push(s.sbu_name);
    if (f?.b_func) parts.push(f.b_func);
    if (l?.location) parts.push(l.location);
    return parts.join('-');
  };

  const openEntityModal = (mode, row = null) => {
    if (mode === 'edit' && row) {
      setEntityForm({
        entity_name: row.entity_name || '',
        sbu_id: row.sbu_id ? String(row.sbu_id) : '',
        b_fun_id: row.b_fun_id ? String(row.b_fun_id) : '',
        loc_id: row.loc_id ? String(row.loc_id) : ''
      });
      setEntityModal({ mode: 'edit', id: row.id });
    } else {
      setEntityForm({ entity_name: '', sbu_id: '', b_fun_id: '', loc_id: '' });
      setEntityModal({ mode: 'add' });
    }
  };

  const handleEntitySave = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        ...entityForm,
        entity_name: entityForm.entity_name || computeEntityName(entityForm.sbu_id, entityForm.b_fun_id, entityForm.loc_id) || 'ALL'
      };
      if (entityModal.mode === 'add') {
        const { data } = await api.post('/superadmin/budget-entities', payload);
        toast.success(data.message || 'Budget entity added successfully!');
      } else {
        const { data } = await api.put(`/superadmin/budget-entities/${entityModal.id}`, payload);
        toast.success(data.message || 'Budget entity updated successfully!');
      }
      setEntityModal(null);
      fetchEntities(entitySearch);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save Budget Entity');
    }
  };

  const handleToggleEntity = async (id) => {
    try {
      const { data } = await api.put(`/superadmin/budget-entities/${id}/toggle`);
      toast.success(data.message || 'Status updated');
      fetchEntities(entitySearch);
    } catch { toast.error('Status change failed'); }
  };

  const handleToggleAllocation = async (id) => {
    try {
      const { data } = await api.put(`/superadmin/allocations/${id}/toggle`);
      toast.success(data.message || 'Status updated');
      fetchAllocations();
    } catch { toast.error('Status change failed'); }
  };

  const stats = useMemo(() => {
    const totalAmt = allocations.reduce((s, a) => s + Number(a.budgeted_amount || 0), 0);
    const consumed = allocations.reduce((s, a) => s + Number(a.budget_amount_consumed || 0), 0);
    const committed = allocations.reduce((s, a) => s + Number(a.committed_amount || 0), 0);
    const remaining = totalAmt - consumed - committed;
    const utilization = totalAmt > 0 ? ((consumed + committed) / totalAmt) * 100 : 0;
    return { total: totalAmt, consumed, committed, remaining, utilization };
  }, [allocations]);

  const openModal = (mode, data = null) => {
    if (mode === 'edit') {
      setForm({ ...data, procurement: data.procurement || data.procurement_indicator || '' });
    } else {
      setForm({
        budget_entity: selectedEntity?.id ? String(selectedEntity.id) : '',
        entity_name: selectedEntity?.entity_name || '',
        sbu_id: '',
        bfun_id: '',
        loc_id: '',
        asset_group: '',
        asset_type: '',
        budget_type: '',
        budgeted_amount: '',
        procurement: '',
        description: '',
        year: yearFilter,
        status: 'Active'
      });
    }
    setModal({ mode, id: data?.id });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const payload = { ...form };
      if (!payload.asset_type) payload.asset_type = null;
      if (!payload.loc_id) payload.loc_id = null;

      if (modal.mode === 'add') {
        await api.post('/superadmin/allocations', payload);
        toast.success('Budget added successfully!');
      } else {
        await api.put(`/superadmin/allocations/${modal.id}`, payload);
        toast.success('Budget updated successfully!');
      }
      setModal(null);
      fetchAllocations();
      fetchEntities(entitySearch);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Operation failed');
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this budget?')) return;
    try {
      const { data } = await api.delete(`/superadmin/allocations/${id}`);
      toast.success(data.message || 'Budget deleted successfully!');
      fetchAllocations();
      fetchEntities(entitySearch);
    } catch (err) { toast.error(err.response?.data?.message || 'Delete failed'); }
  };

  // ── Bulk CSV Upload Helpers ───────────────────────────────
  const openBulkModal = () => {
    setCsvText('');
    setCsvRows([]);
    setCsvError('');
    setUploadResult(null);
    setBulkModal(true);
  };

  const buildTemplateRows = () => {
    const targetYr = uploadYear || yearFilter;
    const headers = ['sbu', 'broad_function', 'location', 'asset_group', 'asset_type', 'budget_type', 'year', 'budgeted_amount', 'description'];
    const sampleSbu = sbus[0]?.sbu_name || 'Mining';
    const sampleFun = functions[0]?.b_func || 'IT';
    const sampleLoc = locations[0]?.location || 'Kolkata';
    const sampleRows = [
      ['ALL', 'ALL', 'ALL', 'IT', 'ALL', 'CAPEX Budgeted', targetYr, 10000000, `Org-wide ALL IT CAPEX Budget (${targetYr})`],
      ['ALL', 'ALL', 'ALL', 'Non IT', 'ALL', 'CAPEX Budgeted', targetYr, 25000000, `Org-wide ALL Non-IT CAPEX Budget (${targetYr})`],
      ['ALL', 'ALL', 'ALL', 'IT', 'ALL', 'OPEX', targetYr, 5000000, `Org-wide ALL IT OPEX Budget (${targetYr})`],
      [sampleSbu, sampleFun, 'ALL', 'IT', 'ALL', 'CAPEX Budgeted', targetYr, 2500000, `SBU + Function Budget (All Locations) (${targetYr})`],
      [sampleSbu, sampleFun, sampleLoc, 'Non IT', 'ALL', 'CAPEX Budgeted', targetYr, 1500000, `Specific Location Budget (${targetYr})`]
    ];
    return { targetYr, headers, sampleRows };
  };

  const downloadTemplateExcel = () => {
    const { targetYr, headers, sampleRows } = buildTemplateRows();
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([headers, ...sampleRows]);
    ws['!cols'] = [
      { wch: 14 }, { wch: 18 }, { wch: 16 }, { wch: 14 }, { wch: 16 },
      { wch: 18 }, { wch: 8 }, { wch: 18 }, { wch: 44 }
    ];
    XLSX.utils.book_append_sheet(wb, ws, 'Budget_Template');
    XLSX.writeFile(wb, `GCARS_Budget_Upload_Template_${targetYr}.xlsx`);
  };

  const downloadTemplateCSV = () => {
    const { targetYr, headers, sampleRows } = buildTemplateRows();
    const csvContent = '\uFEFF' + [
      headers.join(','),
      ...sampleRows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))
    ].join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `GCARS_Budget_Upload_Template_${targetYr}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const exportAllocationsExcel = async () => {
    try {
      const p = new URLSearchParams({
        year: yearFilter,
        page: 1,
        limit: 5000,
        search: debouncedSearch.trim(),
        asset_group: groupFilter,
        budget_type: typeFilter,
        ...(selectedEntity?.id ? { budget_entity: selectedEntity.id } : {})
      }).toString();
      const { data } = await api.get(`/superadmin/allocations?${p}`);
      const list = data.data || [];
      if (!list.length) {
        toast.error('No allocations available to export');
        return;
      }
      const mapRow = (a) => ({
        'ID': a.id,
        'Budget Entity': a.entity_name || 'Global',
        'Asset Group': a.asset_group_name || '',
        'Asset Type': a.asset_type_name || 'All Types',
        'Budget Type': a.budget_type_name || '',
        'Year': a.year || yearFilter,
        'Allocated Amount (Rs)': Number(a.budgeted_amount || 0),
        'Committed Amount (Rs)': Number(a.committed_amount || 0),
        'Consumed Amount (Rs)': Number(a.budget_amount_consumed || 0),
        'Status': a.status || 'Active',
        'Description': a.description || ''
      });
      const capexRows = list.filter(a => Number(a.budget_type) !== 3 && !String(a.budget_type_name || '').toUpperCase().includes('OPEX')).map(mapRow);
      const opexRows  = list.filter(a => Number(a.budget_type) === 3 || String(a.budget_type_name || '').toUpperCase().includes('OPEX')).map(mapRow);

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(capexRows.length ? capexRows : [{ Info: 'No CAPEX allocations' }]), 'CAPEX');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(opexRows.length ? opexRows : [{ Info: 'No OPEX allocations' }]), 'OPEX');
      XLSX.writeFile(wb, `GCARS_Budget_Allocations_${yearFilter}.xlsx`);
      toast.success(`Exported ${list.length} budget allocations to Excel (CAPEX & OPEX tabs)!`);
    } catch {
      toast.error('Excel export failed');
    }
  };

  const exportAllocationsCSV = async () => {
    try {
      const p = new URLSearchParams({
        year: yearFilter,
        page: 1,
        limit: 5000,
        search: debouncedSearch.trim(),
        asset_group: groupFilter,
        budget_type: typeFilter
      }).toString();
      const { data } = await api.get(`/superadmin/allocations?${p}`);
      const list = data.data || [];
      if (!list.length) {
        toast.error('No allocations available to export');
        return;
      }
      const headers = ['ID', 'Budget Entity', 'Asset Group', 'Asset Type', 'Budget Type', 'Year', 'Allocated Amount', 'Committed Amount', 'Consumed Amount', 'Status', 'Description'];
      const rows = list.map(a => [
        a.id,
        a.entity_name || 'Global',
        a.asset_group_name || '',
        a.asset_type_name || 'All Types',
        a.budget_type_name || '',
        a.year || yearFilter,
        a.budgeted_amount || 0,
        a.committed_amount || 0,
        a.budget_amount_consumed || 0,
        a.status || 'Active',
        a.description || ''
      ]);
      const csv = '\uFEFF' + [
        headers.map(h => `"${h}"`).join(','),
        ...rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
      ].join('\r\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `GCARS_Budget_Allocations_${yearFilter}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(`Exported ${list.length} budget allocations!`);
    } catch {
      toast.error('Export failed');
    }
  };

  const parseBulkText = (rawText) => {
    setCsvError('');
    setUploadResult(null);
    const lines = rawText.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim() !== '');
    if (lines.length < 2) {
      setCsvRows([]);
      if (lines.length === 1) setCsvError('Please include a header row and at least one budget data row.');
      return;
    }

    const delimiter = lines[0].includes('\t') && !lines[0].includes(',') ? '\t' : ',';
    const rawHeaders = splitCsvLine(lines[0], delimiter).map(h =>
      h.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
    );
    const mappedHeaders = rawHeaders.map(h => HEADER_ALIASES[h] || h);

    if (!mappedHeaders.includes('budgeted_amount')) {
      setCsvRows([]);
      setCsvError('Missing "budgeted_amount" (or "amount") column in CSV header.');
      return;
    }

    const parsed = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = splitCsvLine(lines[i], delimiter);
      if (cols.every(c => !c)) continue;
      const obj = {};
      mappedHeaders.forEach((key, idx) => {
        obj[key] = cols[idx] ?? '';
      });
      if (!obj.year) obj.year = String(yearFilter);
      if (!obj.budget_type) obj.budget_type = 'CAPEX Budgeted';
      if (!obj.asset_group) obj.asset_group = 'IT';
      parsed.push(obj);
    }

    setCsvRows(parsed);
    if (!parsed.length) setCsvError('No valid budget rows found in file.');
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isExcel = /\.(xlsx|xls)$/i.test(file.name);
    if (isExcel) {
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          setCsvError('');
          setUploadResult(null);
          const wb = XLSX.read(ev.target.result, { type: 'array' });
          const sheetName = wb.SheetNames[0];
          const ws = wb.Sheets[sheetName];
          const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
          if (!aoa || aoa.length < 2) {
            setCsvRows([]);
            setCsvError('Excel sheet must contain a header row and at least one budget row.');
            return;
          }
          const rawHeaders = aoa[0].map(h =>
            String(h || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
          );
          const mappedHeaders = rawHeaders.map(h => HEADER_ALIASES[h] || h);
          if (!mappedHeaders.includes('budgeted_amount')) {
            setCsvRows([]);
            setCsvError('Missing "budgeted_amount" (or "amount") column in Excel header.');
            return;
          }
          const parsed = [];
          for (let i = 1; i < aoa.length; i++) {
            const cols = aoa[i];
            if (!cols || cols.every(c => String(c ?? '').trim() === '')) continue;
            const obj = {};
            mappedHeaders.forEach((key, idx) => {
              obj[key] = cols[idx] !== undefined && cols[idx] !== null ? String(cols[idx]).trim() : '';
            });
            if (!obj.year) obj.year = String(uploadYear || yearFilter);
            if (!obj.budget_type) obj.budget_type = 'CAPEX Budgeted';
            if (!obj.asset_group) obj.asset_group = 'IT';
            parsed.push(obj);
          }
          setCsvRows(parsed);
          setCsvText(`Loaded ${parsed.length} row(s) from Excel file "${file.name}" (Sheet: ${sheetName}).`);
          if (!parsed.length) setCsvError('No valid budget rows found in Excel file.');
        } catch (err) {
          setCsvRows([]);
          setCsvError('Failed to read Excel file. Please use the provided .xlsx template.');
        }
      };
      reader.readAsArrayBuffer(file);
    } else {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const content = String(ev.target?.result || '');
        setCsvText(content);
        parseBulkText(content);
      };
      reader.readAsText(file);
    }
  };

  const handleBulkSubmit = async () => {
    if (!csvRows.length) return;
    setUploading(true);
    try {
      const { data } = await api.post('/superadmin/allocations/bulk-upload', {
        allocations: csvRows,
        defaultYear: uploadYear || yearFilter,
        overrideYear
      });
      if (data.success) {
        setUploadResult(data);
        toast.success(data.message || 'Budgets uploaded successfully');
        if (Number(uploadYear) !== Number(yearFilter)) setYearFilter(Number(uploadYear));
        fetchAllocations();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Bulk upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleCopyYearSubmit = async (e) => {
    e.preventDefault();
    setCopyingYear(true);
    try {
      const { data } = await api.post('/superadmin/allocations/copy-year', {
        sourceYear: Number(copySourceYear),
        targetYear: Number(copyTargetYear),
        adjustmentPct: Number(copyAdjPct || 0)
      });
      if (data.success) {
        toast.success(data.message);
        setCopyYearModal(false);
        setYearFilter(Number(copyTargetYear));
        fetchAllocations();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to initialize new calendar year');
    } finally {
      setCopyingYear(false);
    }
  };

  const years = useMemo(() => {
    const current = new Date().getFullYear();
    return [current - 1, current, current + 1, current + 2, current + 3];
  }, []);

  const hasActiveFormPage = Boolean(entityModal || modal || bulkModal || copyYearModal);

  return (
    <div className="page-content fade-in">
      {!hasActiveFormPage && (
        <>
      <div className="page-header">
        <div>
          <div className="kicker">Finance Head · Budget Entity &amp; Allotment</div>
          <h1 className="page-title">Budget Entity &amp; Budget Allocation</h1>
          <p className="page-subtitle">
            Manage Budget Entities, allocate CAPEX / OPEX budgets per entity, or bulk upload annual budgets
          </p>
        </div>
        <div className="page-actions" style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button className="btn btn-ghost" onClick={exportAllocationsExcel} style={{ display: 'flex', alignItems: 'center', gap: '8px', border: '1px solid var(--border)' }}>
            <FileSpreadsheet size={18} /> Export Excel
          </button>
          <button className="btn btn-ghost" onClick={exportAllocationsCSV} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Download size={18} /> Export CSV
          </button>
          <button className="btn btn-ghost" onClick={() => { setCopySourceYear(yearFilter); setCopyTargetYear(Number(yearFilter) + 1); setCopyAdjPct('0'); setCopyYearModal(true); }} style={{ display: 'flex', alignItems: 'center', gap: '8px', border: '1px solid var(--border)' }}>
            <FileSpreadsheet size={18} /> Initialize New Year
          </button>
          <button className="btn btn-ghost" onClick={() => { setUploadYear(yearFilter); setOverrideYear(false); openBulkModal(); }} style={{ display: 'flex', alignItems: 'center', gap: '8px', border: '1px solid var(--primary)', color: 'var(--primary)' }}>
            <Upload size={18} /> Bulk Upload Excel / CSV
          </button>
          {activeTab === 'entities' ? (
            <button className="btn btn-primary btn-lg" onClick={() => openEntityModal('add')} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Plus size={20} /> Add Budget Entity
            </button>
          ) : (
            <button className="btn btn-primary btn-lg" onClick={() => openModal('add')} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Plus size={20} /> Add Budget
            </button>
          )}
        </div>
      </div>

      {/* Legacy GCARS Sub-Navigation Tabs: Budget Entity List | Budget List */}
      <div style={{ display: 'flex', gap: 0, marginBottom: '20px', borderBottom: '2px solid var(--border)' }}>
        <button
          type="button"
          onClick={() => { setActiveTab('entities'); setSelectedEntity(null); }}
          style={{
            padding: '10px 22px', fontSize: '13.5px', fontWeight: 700,
            background: 'transparent', border: 'none', cursor: 'pointer',
            borderBottom: activeTab === 'entities' ? '3px solid var(--primary)' : '3px solid transparent',
            color: activeTab === 'entities' ? 'var(--primary)' : 'var(--text-muted)',
            marginBottom: '-2px'
          }}
        >
          Budget Entity List ({entityList.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('budgets')}
          style={{
            padding: '10px 22px', fontSize: '13.5px', fontWeight: 700,
            background: 'transparent', border: 'none', cursor: 'pointer',
            borderBottom: activeTab === 'budgets' ? '3px solid var(--teal)' : '3px solid transparent',
            color: activeTab === 'budgets' ? 'var(--teal)' : 'var(--text-muted)',
            marginBottom: '-2px'
          }}
        >
          Budget List {selectedEntity ? `— ${selectedEntity.entity_name}` : `(All Entities · ${total})`}
        </button>
      </div>

      {/* IT Review Toggle — Exclusive for Budget Owners */}
      {isBudgetOwner() && (
        <div className="card" style={{ marginBottom: '24px', padding: '20px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--glass)', border: '1px solid var(--primary-l)', boxShadow: 'var(--shadow-glow-sm)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <div style={{ width: '42px', height: '42px', borderRadius: '12px', background: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white' }}>
              <ShieldCheck size={24} />
            </div>
            <div>
              <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)' }}>IT Review Workflow Control</div>
              <div style={{ fontSize: '12.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                When enabled, IT asset requests will be routed to IT Leadership for technical validation before final approval.
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            {settingLoading ? (
              <div style={{ width: '40px', height: '20px', background: 'var(--bg-3)', borderRadius: '10px', animation: 'pulse 1.5s infinite' }} />
            ) : (
              <label className="toggle-switch" style={{ display: 'flex', alignItems: 'center', cursor: 'pointer', gap: '10px' }}>
                <span style={{ fontSize: '13px', fontWeight: 700, color: sysSettings.it_review_enabled ? 'var(--primary)' : 'var(--text-faint)' }}>
                  {sysSettings.it_review_enabled ? 'ENABLED' : 'DISABLED'}
                </span>
                <div
                  style={{ width: '44px', height: '22px', background: sysSettings.it_review_enabled ? 'var(--primary)' : 'var(--bg-3)', borderRadius: '20px', position: 'relative', cursor: 'pointer', transition: '0.3s' }}
                  onClick={() => saveSetting('it_review_enabled', !sysSettings.it_review_enabled)}
                >
                  <div style={{
                    position: 'absolute', width: '16px', height: '16px', background: 'white', borderRadius: '50%', top: '3px',
                    left: sysSettings.it_review_enabled ? '25px' : '3px', transition: '0.3s',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.2)'
                  }} />
                </div>
              </label>
            )}
          </div>
        </div>
      )}

      {/* Summary Cards */}
      <div className="stat-grid" style={{ marginBottom: '24px' }}>
        <div className="stat-card blue">
          <div className="stat-icon blue"><Wallet size={22} /></div>
          <div className="stat-value">₹{stats.total.toLocaleString('en-IN')}</div>
          <div className="stat-label">Page Allocated ({yearFilter})</div>
        </div>
        <div className="stat-card amber">
          <div className="stat-icon amber"><Activity size={22} /></div>
          <div className="stat-value">₹{stats.consumed.toLocaleString('en-IN')}</div>
          <div className="stat-label">Currently Consumed</div>
        </div>
        <div className="stat-card" style={{ background: 'var(--glass)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
          <div className="stat-icon" style={{ background: 'var(--bg-3)', color: 'var(--text-secondary)' }}><Activity size={22} /></div>
          <div className="stat-value" style={{ color: 'var(--text-secondary)' }}>₹{stats.committed.toLocaleString('en-IN')}</div>
          <div className="stat-label">Pending / Committed</div>
        </div>
        <div className="stat-card teal">
          <div className="stat-icon teal"><ShieldCheck size={22} /></div>
          <div className="stat-value">₹{stats.remaining.toLocaleString('en-IN')}</div>
          <div className="stat-label">Remaining Reserves</div>
        </div>
        <div className="stat-card purple">
          <div className="stat-icon purple"><BarChart3 size={22} /></div>
          <div className="stat-value">{stats.utilization.toFixed(1)}%</div>
          <div className="stat-label">Budget Utilization</div>
        </div>
      </div>

      {/* TAB 1: BUDGET ENTITY LIST (matches legacy list-budgetentity.blade.php) */}
      {activeTab === 'entities' && (
        <>
          <div className="card" style={{ marginBottom: '20px', padding: '14px 16px', display: 'flex', gap: '14px', alignItems: 'center', flexWrap: 'wrap' }}>
            <div className="search-wrap" style={{ maxWidth: '300px', flex: 1 }}>
              <input
                type="text"
                className="search-input"
                placeholder="Search Entity Name, SBU, Broad Function, Location..."
                value={entitySearch}
                onChange={e => setEntitySearch(e.target.value)}
              />
            </div>
            <div style={{ flex: 1 }} />
            <div className="badge badge-muted">{entityList.length} Budget Entities</div>
          </div>

          {entityLoading ? (
            <TableSkeleton rows={8} cols={8} />
          ) : (
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div className="table-wrap horizontal-scroll">
                <table className="table-premium">
                  <thead>
                    <tr>
                      <th style={{ width: '60px' }}>Sl No</th>
                      <th style={{ width: '210px' }}>Action</th>
                      <th style={{ textAlign: 'center', width: '100px' }}>Status</th>
                      <th>Entity Name</th>
                      <th>SBU</th>
                      <th>Broad Function</th>
                      <th>Location</th>
                      <th style={{ textAlign: 'right' }}>Active Budgets</th>
                    </tr>
                  </thead>
                  <tbody>
                    {entityList.map((ent, idx) => (
                      <tr key={ent.id}>
                        <td style={{ color: 'var(--text-faint)' }}>{idx + 1}</td>
                        <td>
                          {ent.status === 'Active' ? (
                            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                              <button
                                className="btn btn-primary btn-sm"
                                style={{ fontSize: '11.5px', padding: '4px 10px' }}
                                onClick={() => {
                                  setSelectedEntity({ id: ent.id, entity_name: ent.entity_name });
                                  setPage(1);
                                  setActiveTab('budgets');
                                }}
                              >
                                Allocate Budget
                              </button>
                              <button
                                className="btn btn-ghost btn-sm"
                                style={{ fontSize: '11.5px', padding: '4px 10px', border: '1px solid var(--border)' }}
                                onClick={() => openEntityModal('edit', ent)}
                              >
                                EDIT
                              </button>
                            </div>
                          ) : (
                            <span style={{ fontSize: '11px', color: 'var(--text-faint)' }}>Inactive</span>
                          )}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <button
                            type="button"
                            onClick={() => handleToggleEntity(ent.id)}
                            className={`badge ${ent.status === 'Active' ? 'badge-success' : 'badge-muted'}`}
                            style={{ cursor: 'pointer', border: 'none', fontSize: '10.5px' }}
                            title="Click to toggle Active / Inactive"
                          >
                            {ent.status}
                          </button>
                        </td>
                        <td style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{ent.entity_name}</td>
                        <td>{ent.sbu_name || 'ALL'}</td>
                        <td>{ent.b_fun_name || 'ALL'}</td>
                        <td>{ent.loc_name || 'ALL'}</td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ fontWeight: 700 }}>₹{Number(ent.total_budgeted || 0).toLocaleString('en-IN')}</div>
                          <div style={{ fontSize: '11px', color: 'var(--text-faint)' }}>{ent.allocation_count || 0} row(s)</div>
                        </td>
                      </tr>
                    ))}
                    {entityList.length === 0 && (
                      <tr>
                        <td colSpan={8} style={{ textAlign: 'center', padding: '60px', color: 'var(--text-faint)' }}>
                          No Budget Entities found. Click <strong>Add Budget Entity</strong> to create one.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* TAB 2: BUDGET LIST (matches legacy list-capex-allocation.blade.php) */}
      {activeTab === 'budgets' && (
        <>
          {selectedEntity && (
            <div className="card" style={{ marginBottom: '16px', padding: '12px 18px', background: 'rgba(13,148,136,0.08)', border: '1px solid rgba(13,148,136,0.25)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
              <div style={{ fontSize: '13.5px' }}>
                <button type="button" className="btn btn-ghost btn-sm" style={{ padding: '2px 8px', marginRight: '8px' }} onClick={() => { setActiveTab('entities'); setSelectedEntity(null); }}>
                  ← Budget Entity List
                </button>
                <span style={{ color: 'var(--text-muted)' }}>Budget List for Entity:</span>{' '}
                <strong style={{ color: 'var(--teal)' }}>{selectedEntity.entity_name}</strong>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setSelectedEntity(null); setPage(1); }}>
                Show All Entities
              </button>
            </div>
          )}

      {/* Filter & Search Bar */}
      <div className="card" style={{ marginBottom: '24px', padding: '16px', display: 'flex', gap: '16px', alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ fontWeight: 700, fontSize: '11px', color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Calendar Year</div>
          <select
            style={{ width: '120px', fontWeight: 600 }}
            className="form-control"
            value={yearFilter}
            onChange={e => setYearFilter(e.target.value)}
          >
            {years.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ fontWeight: 700, fontSize: '11px', color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Category</div>
          <select
            style={{ width: '130px', fontWeight: 600 }}
            className="form-control"
            value={groupFilter}
            onChange={e => setGroupFilter(e.target.value)}
          >
            <option value="">All Categories</option>
            {assetGroups.map(ag => <option key={ag.id} value={ag.id}>{ag.name}</option>)}
          </select>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ fontWeight: 700, fontSize: '11px', color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Type</div>
          <select
            style={{ width: '160px', fontWeight: 600 }}
            className="form-control"
            value={typeFilter}
            onChange={e => setTypeFilter(e.target.value)}
          >
            <option value="">All Types</option>
            {budgetTypes.map(bt => <option key={bt.id} value={bt.id}>{bt.budget_type}</option>)}
          </select>
        </div>

        <div className="search-wrap" style={{ maxWidth: '220px' }}>
          <input
            type="text"
            className="search-input"
            placeholder="Search entity, asset or remark..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
          />
        </div>

        <div style={{ flex: 1 }} />

        <button className="btn btn-ghost btn-sm" onClick={() => { setSearchTerm(''); setGroupFilter(''); setTypeFilter(''); setPage(1); }}>
          Reset
        </button>

        <div className="badge badge-muted">
          {total} Total Records
        </div>
      </div>

      {loading ? (
        <TableSkeleton rows={8} cols={8} />
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="table-wrap horizontal-scroll">
            <table className="table-premium">
              <thead>
                <tr>
                  <th style={{ width: '52px' }}>Sl No</th>
                  <th style={{ textAlign: 'center', width: '90px' }}>Status</th>
                  <th style={{ width: '110px' }}>Action</th>
                  <th>Entity Name</th>
                  <th>Asset Group</th>
                  <th>Asset Type</th>
                  <th>Budget Type</th>
                  <th style={{ textAlign: 'right' }}>Allocation (Rs)</th>
                  <th style={{ textAlign: 'right' }}>Committed / Consumed</th>
                  <th style={{ textAlign: 'center' }}>Year</th>
                </tr>
              </thead>
              <tbody>
                {allocations.map((a, idx) => {
                  const allocAmt = Number(a.budgeted_amount || 0);
                  const utilPct = allocAmt > 0
                    ? (((Number(a.budget_amount_consumed || 0) + Number(a.committed_amount || 0)) / allocAmt) * 100).toFixed(1)
                    : '0.0';
                  return (
                    <tr key={a.id}>
                      <td style={{ color: 'var(--text-faint)' }}>{((page - 1) * limit) + idx + 1}</td>
                      <td style={{ textAlign: 'center' }}>
                        <button
                          type="button"
                          onClick={() => handleToggleAllocation(a.id)}
                          className={`badge ${a.status === 'Active' ? 'badge-success' : 'badge-muted'}`}
                          style={{ cursor: 'pointer', border: 'none', fontSize: '10px' }}
                          title="Click to toggle Active / Inactive"
                        >
                          {a.status}
                        </button>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '4px' }}>
                          <button className="btn btn-ghost btn-sm" style={{ fontSize: '11px', padding: '3px 8px', border: '1px solid var(--border)' }} onClick={() => openModal('edit', a)} title="Edit">EDIT</button>
                          <button className="btn btn-ghost btn-icon" style={{ color: 'var(--coral)' }} onClick={() => handleDelete(a.id)} title="Delete"><Trash2 size={14} /></button>
                        </div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 700, fontSize: '13px', color: 'var(--text-primary)' }}>{a.entity_name || 'Global'}</div>
                        <div style={{ fontSize: '10.5px', color: 'var(--text-faint)' }}>ID: ALLOC-{a.id.toString().padStart(4, '0')}</div>
                      </td>
                      <td style={{ fontWeight: 600, fontSize: '12.5px' }}>{a.asset_group_name || 'All Groups'}</td>
                      <td style={{ fontSize: '12.5px' }}>{a.asset_type_name || 'All Types'}</td>
                      <td>
                        <span className={`badge ${(a.budget_type_name || '').includes('CAPEX') ? 'badge-amber' : 'badge-teal'}`}>
                          {a.budget_type_name}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--text-primary)', fontSize: '13.5px' }}>
                        ₹{allocAmt.toLocaleString('en-IN')}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '11.5px', fontWeight: 600 }}>
                          Cmt: ₹{Number(a.committed_amount || 0).toLocaleString('en-IN')} · Cns: ₹{Number(a.budget_amount_consumed || 0).toLocaleString('en-IN')}
                        </div>
                        <div style={{ fontSize: '10px', color: 'var(--text-faint)' }}>{utilPct}% utilized</div>
                      </td>
                      <td style={{ textAlign: 'center', fontWeight: 700 }}>{a.year}</td>
                    </tr>
                  );
                })}
                {allocations.length === 0 && (
                  <tr>
                    <td colSpan={10} style={{ textAlign: 'center', padding: '80px', color: 'var(--text-faint)' }}>
                      <div style={{ fontSize: '40px', marginBottom: '16px', display: 'flex', justifyContent: 'center', opacity: 0.2 }}>
                        <Search size={48} />
                      </div>
                      <div style={{ fontSize: '15px', fontWeight: 600 }}>No budgets found</div>
                      <div style={{ fontSize: '13px' }}>Click <strong>Add Budget</strong> or upload an Excel/CSV template</div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Pagination */}
      {!loading && total > limit && (
        <div style={{ marginTop: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 8px' }}>
          <span style={{ fontSize: '13px', color: 'var(--text-faint)' }}>
            Showing {((page - 1) * limit) + 1} to {Math.min(page * limit, total)} of {total}
          </span>
          <div className="pagination">
            <button className="page-btn" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}><ChevronLeft size={16} /></button>
            {Array.from({ length: Math.min(10, Math.ceil(total / limit)) }, (_, i) => i + 1).map(p => (
              <button key={p} className={`page-btn ${p === page ? 'active' : ''}`} onClick={() => setPage(p)}>{p}</button>
            ))}
            <button className="page-btn" onClick={() => setPage(p => p + 1)} disabled={page >= Math.ceil(total / limit)}><ChevronRight size={16} /></button>
          </div>
        </div>
      )}
        </>
      )}
        </>
      )}

      {/* FULL PAGE: Add / Edit Budget Entity (matches legacy add-budgetentity.blade.php) */}
      {entityModal && (
        <div style={{ maxWidth: '860px', margin: '0 auto' }}>
          <div className="page-header" style={{ marginBottom: '20px' }}>
            <div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEntityModal(null)} style={{ marginBottom: '8px', padding: '4px 10px' }}>
                ← Back to Budget Entity List
              </button>
              <h1 className="page-title" style={{ margin: 0 }}>{entityModal.mode === 'add' ? 'Budget Entity Add' : 'Edit Budget Entity'}</h1>
            </div>
          </div>
          <div className="card" style={{ padding: '24px' }}>
            <form onSubmit={handleEntitySave}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '18px' }}>
                <div className="form-group">
                  <label className="form-label">Budget Entity</label>
                  <input className="form-control" value={entityForm.entity_name} readOnly placeholder="Auto-generated from SBU - Broad Function - Location" />
                </div>
                <div className="form-group">
                  <label className="form-label">SBU</label>
                  <select
                    className="form-control"
                    value={entityForm.sbu_id}
                    onChange={e => {
                      const v = e.target.value;
                      setEntityForm(f => ({ ...f, sbu_id: v, entity_name: computeEntityName(v, f.b_fun_id, f.loc_id) }));
                    }}
                  >
                    <option value="">---Select (ALL)---</option>
                    {sbus.map(s => <option key={s.id} value={s.id}>{s.sbu_name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Broad Function</label>
                  <select
                    className="form-control"
                    value={entityForm.b_fun_id}
                    onChange={e => {
                      const v = e.target.value;
                      setEntityForm(f => ({ ...f, b_fun_id: v, entity_name: computeEntityName(f.sbu_id, v, f.loc_id) }));
                    }}
                  >
                    <option value="">---Select (ALL)---</option>
                    {functions.map(fn => <option key={fn.id} value={fn.id}>{fn.b_func}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Location <small>(Optional)</small></label>
                  <select
                    className="form-control"
                    value={entityForm.loc_id}
                    onChange={e => {
                      const v = e.target.value;
                      setEntityForm(f => ({ ...f, loc_id: v, entity_name: computeEntityName(f.sbu_id, f.b_fun_id, v) }));
                    }}
                  >
                    <option value="">---Select (ALL Locations)---</option>
                    {locations.map(l => <option key={l.id} value={l.id}>{l.location}</option>)}
                  </select>
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '24px', paddingTop: '16px', borderTop: '1px solid var(--border)' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setEntityModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" style={{ padding: '0 28px' }}>Submit</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* FULL PAGE: Add / Edit Budget (matches legacy add-capex-allocation.blade.php) */}
      {modal && (
        <div style={{ maxWidth: '860px', margin: '0 auto' }}>
          <div className="page-header" style={{ marginBottom: '20px' }}>
            <div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setModal(null)} style={{ marginBottom: '8px', padding: '4px 10px' }}>
                ← Back to Budget List
              </button>
              <h1 className="page-title" style={{ margin: 0 }}>{modal.mode === 'add' ? 'Add Budget' : 'Edit Budget'}</h1>
              <div style={{ fontSize: '12.5px', color: 'var(--text-faint)', marginTop: '4px' }}>Year: {form.year || yearFilter}</div>
            </div>
          </div>

          <div className="card" style={{ padding: '24px' }}>
            <form onSubmit={handleSubmit}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                {modal.mode === 'add' && selectedEntity ? (
                  <div className="form-group">
                    <label className="form-label">Budget Entity</label>
                    <input className="form-control" value={selectedEntity.entity_name} readOnly />
                  </div>
                ) : modal.mode === 'add' ? (
                  <>
                    <div className="form-group">
                      <label className="form-label">SBU</label>
                      <SearchableSelect
                        value={form.sbu_id}
                        onChange={val => setForm({ ...form, sbu_id: val })}
                        required
                        placeholder="Select SBU..."
                        options={sbus.map(s => ({ value: s.id, label: s.sbu_name }))}
                      />
                    </div>

                    <div className="form-row">
                      <div className="form-group">
                        <label className="form-label">Broad Function</label>
                        <SearchableSelect
                          value={form.bfun_id}
                          onChange={val => setForm({ ...form, bfun_id: val })}
                          required
                          placeholder="Select Function..."
                          options={functions.map(f => ({ value: f.id, label: f.b_func }))}
                        />
                      </div>

                      <div className="form-group">
                        <label className="form-label">Location <small>(Optional)</small></label>
                        <SearchableSelect
                          value={form.loc_id}
                          onChange={val => setForm({ ...form, loc_id: val })}
                          placeholder="All Locations (Optional)"
                          options={locations.map(l => ({ value: l.id, label: l.location }))}
                        />
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="form-group">
                    <label className="form-label">Budget Entity</label>
                    <input className="form-control" value={form.entity_name || ''} disabled />
                  </div>
                )}

                <div className="form-row">
                  <div className="form-group">
                    <label className="form-label">Asset Group</label>
                    <select
                      className="form-control"
                      value={form.asset_group}
                      onChange={e => setForm({ ...form, asset_group: e.target.value, asset_type: '' })}
                      disabled={modal.mode === 'edit'}
                      required
                    >
                      <option value="">Select Group...</option>
                      {assetGroups.map(ag => <option key={ag.id} value={ag.id}>{ag.name}</option>)}
                    </select>
                  </div>

                  <div className="form-group">
                    <label className="form-label">Budget Type</label>
                    <select
                      className="form-control"
                      value={form.budget_type}
                      onChange={e => setForm({ ...form, budget_type: e.target.value })}
                      disabled={modal.mode === 'edit'}
                      required
                    >
                      <option value="">Select Type...</option>
                      {budgetTypes.map(bt => <option key={bt.id} value={bt.id}>{bt.budget_type}</option>)}
                    </select>
                  </div>
                </div>

                <div className="form-row">
                  <div className="form-group">
                    <label className="form-label">Asset Type <small>(Optional)</small></label>
                    <select
                      className="form-control"
                      value={form.asset_type || ''}
                      onChange={e => {
                        const val = e.target.value;
                        const found = assetTypes.find(t => String(t.id) === String(val));
                        setForm({ ...form, asset_type: val, procurement: found?.procurement_indicator || '' });
                      }}
                      disabled={modal.mode === 'edit'}
                    >
                      <option value="">All Types (Broad Allocation)</option>
                      {assetTypes.filter(t => !form.asset_group || String(t.asset_group) === String(form.asset_group)).map(at => (
                        <option key={at.id} value={at.id}>{at.asset_name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="form-group">
                    <label className="form-label">Procurement Indicator</label>
                    <input
                      className="form-control"
                      value={form.procurement || ''}
                      readOnly
                      placeholder="Auto-filled from Asset Type"
                    />
                  </div>
                </div>

                <div className="form-row">
                  <div className="form-group">
                    <label className="form-label" style={{ color: 'var(--primary)', fontWeight: 700 }}>Budget Amount (₹) *</label>
                    <input
                      type="number"
                      className="form-control"
                      style={{ fontSize: '18px', fontWeight: 800, height: '46px' }}
                      placeholder="0.00"
                      value={form.budgeted_amount}
                      onChange={e => setForm({ ...form, budgeted_amount: e.target.value })}
                      required
                      min="0"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Year *</label>
                    <select
                      className="form-control"
                      value={form.year || yearFilter}
                      onChange={e => setForm({ ...form, year: Number(e.target.value) })}
                      disabled={modal.mode === 'edit'}
                      required
                    >
                      {years.map(y => <option key={y} value={y}>{y}</option>)}
                    </select>
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Budget Description</label>
                  <textarea
                    className="form-control"
                    placeholder="Provide context for this allocation..."
                    value={form.description || ''}
                    onChange={e => setForm({ ...form, description: e.target.value })}
                  />
                </div>

                {modal.mode === 'edit' && (
                  <div className="form-group">
                    <label className="form-label">Status</label>
                    <select className="form-control" value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                    </select>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '24px', paddingTop: '16px', borderTop: '1px solid var(--border)' }}>
                <button type="button" className="btn btn-ghost" style={{ padding: '0 20px' }} onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" style={{ padding: '0 28px', height: '44px' }}>
                  {modal.mode === 'add' ? 'Submit' : 'Update Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* FULL PAGE: Bulk Excel / CSV Budget Upload */}
      {bulkModal && (
        <div style={{ maxWidth: '960px', margin: '0 auto' }}>
          <div className="page-header" style={{ marginBottom: '20px' }}>
            <div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setBulkModal(false)} style={{ marginBottom: '8px', padding: '4px 10px' }}>
                ← Back to Budget Allocation
              </button>
              <h1 className="page-title" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '10px' }}>
                <FileSpreadsheet size={24} color="var(--primary)" /> Bulk Upload Annual Budgets (Excel / CSV)
              </h1>
              <div style={{ fontSize: '12.5px', color: 'var(--text-faint)', marginTop: '4px' }}>
                Upload an Excel (.xlsx/.xls) or CSV file, or paste rows directly. Existing matching allocations are updated automatically.
              </div>
            </div>
          </div>

          <div className="card" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
              <div style={{ padding: '14px 16px', background: 'var(--bg-2)', borderRadius: '10px', border: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)' }}>
                  <div style={{ fontWeight: 700, color: 'var(--text-primary)', marginBottom: '4px' }}>CSV Columns (Use <code>ALL</code> for Org-wide / All SBU / All Functions / All Locations)</div>
                  <code>sbu, broad_function, location, asset_group, asset_type, budget_type, year, budgeted_amount, description</code>
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={downloadTemplateExcel} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <FileSpreadsheet size={14} /> Download Excel Template (.xlsx)
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={downloadTemplateCSV} style={{ border: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Download size={14} /> CSV Template
                  </button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', alignItems: 'center', padding: '12px 14px', background: 'var(--bg-2)', borderRadius: '10px', border: '1px solid var(--border)' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ marginBottom: '4px' }}>Target Calendar Year</label>
                  <select className="form-control" value={uploadYear} onChange={e => setUploadYear(Number(e.target.value))}>
                    {years.map(y => <option key={y} value={y}>Calendar Year {y}</option>)}
                  </select>
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', cursor: 'pointer', marginTop: '18px' }}>
                  <input type="checkbox" checked={overrideYear} onChange={e => setOverrideYear(e.target.checked)} />
                  <span>Force all uploaded rows into Calendar Year <strong>{uploadYear}</strong></span>
                </label>
              </div>

              <div className="form-group">
                <label className="form-label">1. Select Excel (.xlsx / .xls) or CSV File</label>
                <input type="file" accept=".xlsx,.xls,.csv,.txt" className="form-control" onChange={handleFileUpload} />
              </div>

              <div className="form-group">
                <label className="form-label">Or Paste CSV / Excel Data</label>
                <textarea
                  className="form-control"
                  rows={5}
                  style={{ fontFamily: 'var(--mono)', fontSize: '12px' }}
                  placeholder={'sbu,broad_function,location,asset_group,asset_type,budget_type,year,budgeted_amount,description\nMining,IT,Kolkata,IT,,CAPEX Budgeted,2026,2500000,Annual IT Budget'}
                  value={csvText}
                  onChange={e => { setCsvText(e.target.value); parseBulkText(e.target.value); }}
                />
                {csvError && <div style={{ color: 'var(--coral)', fontSize: '12.5px', marginTop: '6px', fontWeight: 600 }}>{csvError}</div>}
              </div>

              {csvRows.length > 0 && !uploadResult && (
                <div>
                  <div style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--teal)', marginBottom: '8px' }}>
                    ✓ {csvRows.length} budget row(s) ready to import (Preview)
                  </div>
                  <div className="table-wrap horizontal-scroll" style={{ maxHeight: '220px', overflowY: 'auto', border: '1px solid var(--border)', borderRadius: '8px' }}>
                    <table style={{ fontSize: '12px' }}>
                      <thead>
                        <tr>
                          <th>SBU</th>
                          <th>Function</th>
                          <th>Location</th>
                          <th>Group</th>
                          <th>Asset Type</th>
                          <th>Budget Type</th>
                          <th>Year</th>
                          <th style={{ textAlign: 'right' }}>Amount (₹)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {csvRows.slice(0, 15).map((r, idx) => (
                          <tr key={idx}>
                            <td>{r.sbu || 'ALL'}</td>
                            <td>{r.broad_function || 'ALL'}</td>
                            <td>{r.location || 'ALL'}</td>
                            <td>{r.asset_group}</td>
                            <td>{r.asset_type || 'All'}</td>
                            <td>{r.budget_type}</td>
                            <td>{r.year}</td>
                            <td style={{ textAlign: 'right', fontWeight: 700 }}>{r.budgeted_amount}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {uploadResult && (
                <div style={{ padding: '14px 16px', borderRadius: '10px', background: 'var(--bg-2)', border: '1px solid var(--border)' }}>
                  <div style={{ fontWeight: 700, fontSize: '14px', color: 'var(--teal)', marginBottom: '6px' }}>
                    ✓ {uploadResult.message}
                  </div>
                  <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)' }}>
                    Created: <strong>{uploadResult.created}</strong> · Updated: <strong>{uploadResult.updated}</strong> · Skipped: <strong>{uploadResult.failed || 0}</strong>
                  </div>
                  {uploadResult.errors?.length > 0 && (
                    <ul style={{ margin: '10px 0 0', paddingLeft: '18px', color: 'var(--coral)', fontSize: '12px', maxHeight: '120px', overflowY: 'auto' }}>
                      {uploadResult.errors.map((errMsg, idx) => <li key={idx}>{errMsg}</li>)}
                    </ul>
                  )}
                </div>
              )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '8px', paddingTop: '16px', borderTop: '1px solid var(--border)' }}>
              <button type="button" className="btn btn-ghost" onClick={() => setBulkModal(false)}>Cancel</button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!csvRows.length || uploading}
                onClick={handleBulkSubmit}
                style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
              >
                <Upload size={16} />
                {uploading ? 'Uploading Budgets...' : `Upload ${csvRows.length} Budget Row(s) for ${uploadYear}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FULL PAGE: Initialize New Calendar Year Budgets */}
      {copyYearModal && (
        <div style={{ maxWidth: '640px', margin: '0 auto' }}>
          <div className="page-header" style={{ marginBottom: '20px' }}>
            <div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCopyYearModal(false)} style={{ marginBottom: '8px', padding: '4px 10px' }}>
                ← Back to Budget Allocation
              </button>
              <h1 className="page-title" style={{ margin: 0 }}>Initialize New Calendar Year Budgets</h1>
            </div>
          </div>
          <div className="card" style={{ padding: '24px' }}>
            <form onSubmit={handleCopyYearSubmit}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: 0 }}>
                  Initializes all active budget entries from the source Calendar Year into the target Calendar Year and sets <strong>all allocated, committed, and consumed amounts in the target Calendar Year to ₹0</strong> — ready for Finance Head to enter or bulk-upload the new year&apos;s budgets.
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                  <div className="form-group">
                    <label className="form-label">Source Calendar Year</label>
                    <select className="form-control" value={copySourceYear} onChange={e => setCopySourceYear(Number(e.target.value))}>
                      {years.map(y => <option key={y} value={y}>Calendar Year {y}</option>)}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Target New Calendar Year</label>
                    <select className="form-control" value={copyTargetYear} onChange={e => setCopyTargetYear(Number(e.target.value))}>
                      {years.map(y => <option key={y} value={y}>Calendar Year {y}</option>)}
                    </select>
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '24px', paddingTop: '16px', borderTop: '1px solid var(--border)' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setCopyYearModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={copyingYear || copySourceYear === copyTargetYear}>
                  {copyingYear ? 'Initializing...' : `Initialize ${copyTargetYear} Budgets`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
