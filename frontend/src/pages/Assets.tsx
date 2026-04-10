import { useState, useMemo, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2, X } from 'lucide-react';
import { assetApi } from '@/api/client';

import { PHYS_API, LEVEL_CFG } from '@/components/assets/constants';
import { CHILD_OF } from '@/components/assets/types';
import { authFetch, filterTree, collectAllIds, findNode } from '@/components/assets/treeUtils';
import { type PhysNode, type PhysLevel, type SqlAsset, type DragState } from '@/components/assets/types';
import { PhysTreePanel } from '@/components/assets/PhysTreePanel';
import { NodeDetailPanel } from '@/components/assets/NodeDetailPanel';
import { AuditLogPanel } from '@/components/assets/AuditLogPanel';
import { ToastStack, type Toast } from '@/components/assets/ToastStack';

// ─── Assets Page ──────────────────────────────────────────────
export function Assets() {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [sel, setSel] = useState<{ node: PhysNode; level: PhysLevel } | null>(null);
  const [addChildName, setAddChildName] = useState('');
  const [treeAddTo, setTreeAddTo] = useState<{ parentId: string; level: PhysLevel } | null>(null);
  const [treeAddName, setTreeAddName] = useState('');
  const [addRootName, setAddRootName] = useState('');
  const [showRootForm, setShowRootForm] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [multiSel, setMultiSel] = useState<Set<string>>(new Set());
  const [multiLvl, setMultiLvl] = useState<PhysLevel | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [linkSearch, setLinkSearch] = useState('');
  const [showAudit, setShowAudit] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [payloadForm, setPayloadForm] = useState<Record<string, string | number | boolean>>({});
  const [payloadSaving, setPayloadSaving] = useState(false);

  const toast = (msg: string, ok = true) => {
    const id = Date.now();
    setToasts(t => [...t, { id, msg, ok }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3000);
  };
  const qc = useQueryClient();

  // ── Queries ──────────────────────────────────────────────────
  const { data: physTree, isLoading, isError, refetch } = useQuery<PhysNode[]>({
    queryKey: ['phys-tree'],
    queryFn: () =>
      authFetch(`${PHYS_API}/tree`).then(r => {
        if (!r.ok) throw new Error('API hatası');
        return r.json();
      }),
    refetchInterval: 10000,
    retry: 1,
  });

  const { data: sqlAssetsData } = useQuery({
    queryKey: ['sql-assets-all'],
    queryFn: () => assetApi.getAll({ limit: 500 }).then(r => r.data?.data ?? []),
    refetchInterval: 30000,
  });

  const { data: auditData } = useQuery({
    queryKey: ['phys-audit'],
    queryFn: () => authFetch(`${PHYS_API}/audit-log`).then(r => r.json()),
    enabled: showAudit,
    refetchInterval: showAudit ? 5000 : false,
  });

  const holdings: PhysNode[] = physTree ?? [];
  const sqlAssets: SqlAsset[] = sqlAssetsData ?? [];

  // Online map: assetId -> bool
  const onlineMap = useMemo(() => {
    const m = new Map<number, boolean>();
    for (const a of sqlAssets) m.set(a.assetId, a.isOnline ?? false);
    return m;
  }, [sqlAssets]);

  // Filtered tree for search
  const filteredHoldings = useMemo(
    () => filterTree(holdings, searchTerm),
    [holdings, searchTerm],
  );

  // Auto-expand all on search
  useEffect(() => {
    if (searchTerm) {
      setExpanded(new Set(collectAllIds(holdings)));
    }
  }, [searchTerm]);

  const liveNode = sel ? (findNode(holdings, sel.node.id) ?? sel.node) : null;

  // Sync payload form when selected node changes
  useEffect(() => {
    if (liveNode?.payload && typeof liveNode.payload === 'object') {
      setPayloadForm(liveNode.payload as Record<string, string | number | boolean>);
    } else {
      setPayloadForm({});
    }
  }, [liveNode?.id]);

  // Linked SQL asset
  const linkedAsset = useMemo(
    () => liveNode?.linkedAssetId != null
      ? sqlAssets.find(a => a.assetId === liveNode.linkedAssetId) ?? null
      : null,
    [liveNode, sqlAssets],
  );

  // Link search results
  const linkSearchResults = useMemo(() => {
    if (!linkSearch.trim()) return [];
    const q = linkSearch.toLowerCase();
    return sqlAssets.filter(a =>
      a.assetName?.toLowerCase().includes(q) || a.assetCode?.toLowerCase().includes(q)
    ).slice(0, 8);
  }, [linkSearch, sqlAssets]);

  // ── Helpers ──────────────────────────────────────────────────
  const expand = (id: string) =>
    setExpanded(s => { const n = new Set(s); n.add(id); return n; });

  const toggle = (id: string) =>
    setExpanded(s => { const n = new Set(s); if (n.has(id)) { n.delete(id); } else { n.add(id); } return n; });

  const select = (node: PhysNode, level: PhysLevel) => {
    setSel({ node, level });
    setMultiSel(new Set());
    setAddChildName('');
    setTreeAddTo(null);
    setLinkSearch('');
  };

  const multiToggle = (id: string, level: PhysLevel) => {
    setMultiSel(s => {
      const n = new Set(s);
      if (n.has(id)) { n.delete(id); if (n.size === 0) setMultiLvl(null); }
      else { n.add(id); setMultiLvl(level); }
      return n;
    });
    setSel(null);
  };

  // ── API actions ──────────────────────────────────────────────
  const doDelete = async (id: string, level: PhysLevel, name: string) => {
    if (!confirm(`"${name}" ve tüm alt öğeler silinecek. Onaylıyor musunuz?`)) return;
    try {
      const r = await authFetch(`${PHYS_API}/${level}/${id}`, { method: 'DELETE' });
      if (!r.ok) throw new Error();
      if (sel?.node.id === id) setSel(null);
      qc.invalidateQueries({ queryKey: ['phys-tree'] });
      qc.invalidateQueries({ queryKey: ['phys-audit'] });
      toast(`"${name}" silindi`);
    } catch {
      toast('Silme başarısız', false);
    }
  };

  const doBulkDelete = async () => {
    if (!multiLvl || multiSel.size === 0) return;
    if (!confirm(`${multiSel.size} öğe silinecek. Onaylıyor musunuz?`)) return;
    for (const id of multiSel) {
      const node = findNode(holdings, id);
      if (node) await authFetch(`${PHYS_API}/${multiLvl}/${id}`, { method: 'DELETE' });
    }
    setMultiSel(new Set());
    setMultiLvl(null);
    qc.invalidateQueries({ queryKey: ['phys-tree'] });
    qc.invalidateQueries({ queryKey: ['phys-audit'] });
  };

  const doAdd = async (parentId: string, parentLevel: PhysLevel, name: string) => {
    const endpoint: PhysLevel | undefined = CHILD_OF[parentLevel];
    if (!endpoint || !name.trim()) return;
    try {
      const r = await authFetch(`${PHYS_API}/${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ parentId, name: name.trim() }),
      });
      if (!r.ok) throw new Error();
      expand(parentId);
      qc.invalidateQueries({ queryKey: ['phys-tree'] });
      qc.invalidateQueries({ queryKey: ['phys-audit'] });
      toast(`${LEVEL_CFG[endpoint as PhysLevel].label} eklendi`);
    } catch {
      toast('Ekleme başarısız', false);
    }
  };

  const doAddRoot = async (name: string) => {
    if (!name.trim()) return;
    try {
      const r = await authFetch(`${PHYS_API}/holding`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim() }),
      });
      if (!r.ok) throw new Error();
      setAddRootName('');
      setShowRootForm(false);
      qc.invalidateQueries({ queryKey: ['phys-tree'] });
      qc.invalidateQueries({ queryKey: ['phys-audit'] });
      toast('Holding eklendi');
    } catch {
      toast('Holding eklenemedi', false);
    }
  };

  const loadDemo = async () => {
    await authFetch(`${PHYS_API}/demo`, { method: 'POST' });
    qc.invalidateQueries({ queryKey: ['phys-tree'] });
    qc.invalidateQueries({ queryKey: ['phys-audit'] });
  };

  const doAutoLink = async () => {
    try {
      const r = await authFetch(`${PHYS_API}/auto-link`, { method: 'POST' });
      if (!r.ok) {
        const text = await r.text().catch(() => '');
        console.error('[auto-link]', r.status, text);
        throw new Error(`HTTP ${r.status}`);
      }
      const data = await r.json();
      qc.invalidateQueries({ queryKey: ['phys-tree'] });
      qc.invalidateQueries({ queryKey: ['phys-audit'] });
      qc.invalidateQueries({ queryKey: ['sql-assets-all'] });
      toast(`${data.matched} bilgisayar eşleştirildi`);
    } catch (err) {
      console.error('[auto-link]', err);
      toast(`Eşleştirme başarısız: ${err instanceof Error ? err.message : String(err)}`, false);
    }
  };

  const doMove = async (nodeId: string, level: PhysLevel, newParentId: string) => {
    try {
      const r = await authFetch(`${PHYS_API}/move`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nodeType: level, nodeId, newParentId }),
      });
      if (!r.ok) throw new Error();
      qc.invalidateQueries({ queryKey: ['phys-tree'] });
      qc.invalidateQueries({ queryKey: ['phys-audit'] });
      toast('Taşındı');
    } catch {
      toast('Taşıma başarısız', false);
    }
  };

  const doLink = async (pcId: string, assetId: number | null) => {
    try {
      const r = await authFetch(`${PHYS_API}/bilgisayar/${pcId}/link`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assetId }),
      });
      if (!r.ok) throw new Error();
      setLinkSearch('');
      qc.invalidateQueries({ queryKey: ['phys-tree'] });
      qc.invalidateQueries({ queryKey: ['phys-audit'] });
      toast(assetId ? 'Bağlantı kuruldu' : 'Bağlantı kaldırıldı');
    } catch {
      toast('Bağlantı işlemi başarısız', false);
    }
  };

  const doRename = async (id: string, level: PhysLevel, newName: string) => {
    try {
      const r = await authFetch(`${PHYS_API}/${level}/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newName }),
      });
      if (!r.ok) throw new Error();
      qc.invalidateQueries({ queryKey: ['phys-tree'] });
      qc.invalidateQueries({ queryKey: ['phys-audit'] });
      toast('Ad güncellendi');
    } catch {
      toast('Yeniden adlandırma başarısız', false);
    }
  };

  const savePayload = async () => {
    if (!liveNode || !sel) return;
    setPayloadSaving(true);
    try {
      const r = await authFetch(`${PHYS_API}/${sel.level}/${liveNode.id}/payload`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ payload: payloadForm }),
      });
      if (!r.ok) throw new Error();
      qc.invalidateQueries({ queryKey: ['phys-tree'] });
      toast('Metadata kaydedildi');
    } catch {
      toast('Kayıt başarısız', false);
    } finally {
      setPayloadSaving(false);
    }
  };

  // ── Drag & Drop ──────────────────────────────────────────────
  const handleDragStart = (e: React.DragEvent, node: PhysNode, level: PhysLevel) => {
    e.dataTransfer.effectAllowed = 'move';
    setDragState({ nodeId: node.id, level });
  };

  const handleDragEnter = (e: React.DragEvent, node: PhysNode, level: PhysLevel) => {
    e.preventDefault();
    if (!dragState) return;
    const validDrop =
      (dragState.level === 'bilgisayar' && level === 'oda') ||
      (dragState.level === 'eklenti' && level === 'bilgisayar');
    if (validDrop && node.id !== dragState.nodeId) setDropTargetId(node.id);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropTargetId(null);
  };

  const handleDrop = (e: React.DragEvent, node: PhysNode, _level: PhysLevel) => {
    e.preventDefault();
    if (!dragState || dropTargetId !== node.id) { setDragState(null); setDropTargetId(null); return; }
    doMove(dragState.nodeId, dragState.level, node.id);
    setDragState(null);
    setDropTargetId(null);
  };

  // ── Tree inline add ──────────────────────────────────────────
  const startTreeAdd = (parentId: string, level: PhysLevel) => {
    setTreeAddTo({ parentId, level });
    setTreeAddName('');
    expand(parentId);
  };

  const submitTreeAdd = async () => {
    if (!treeAddTo) return;
    await doAdd(treeAddTo.parentId, treeAddTo.level, treeAddName);
    setTreeAddTo(null);
    setTreeAddName('');
  };

  // ── Right panel add ──────────────────────────────────────────
  const submitRightAdd = async () => {
    if (!sel || !liveNode || !addChildName.trim()) return;
    await doAdd(liveNode.id, sel.level, addChildName);
    setAddChildName('');
  };

  // ── Render ───────────────────────────────────────────────────
  return (
    <div className="flex flex-col gap-3 h-[calc(100vh-8rem)]">

      {/* Bulk actions bar */}
      {multiSel.size > 0 && (
        <div className="flex items-center gap-3 px-3 py-2 rounded-lg bg-blue-500/10 border border-blue-500/20 text-xs font-mono-val flex-shrink-0">
          <span className="text-blue-400">{multiSel.size} öğe seçildi</span>
          <button
            onClick={doBulkDelete}
            className="flex items-center gap-1.5 px-3 py-1 rounded bg-red-500/15 text-red-400 border border-red-500/20 hover:bg-red-500/25 transition-all"
          >
            <Trash2 size={11} /> Seçilileri Sil
          </button>
          <button
            onClick={() => { setMultiSel(new Set()); setMultiLvl(null); }}
            className="ml-auto text-[#555d6e] hover:text-[#8b919e]"
          >
            <X size={12} />
          </button>
        </div>
      )}

      <div className="flex gap-3 flex-1 min-h-0">

        {/* LEFT — Fiziksel Ağaç */}
        <PhysTreePanel
          filteredHoldings={filteredHoldings}
          isLoading={isLoading}
          isError={isError}
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          expanded={expanded}
          selectedId={sel?.node.id ?? null}
          multiSel={multiSel}
          onlineMap={onlineMap}
          dragState={dragState}
          dropTargetId={dropTargetId}
          treeAddTo={treeAddTo}
          treeAddName={treeAddName}
          onTreeAddNameChange={setTreeAddName}
          showRootForm={showRootForm}
          addRootName={addRootName}
          onAddRootNameChange={setAddRootName}
          onRefetch={() => refetch()}
          onLoadDemo={loadDemo}
          onAutoLink={doAutoLink}
          onToggleRootForm={() => setShowRootForm(v => !v)}
          onAddRoot={doAddRoot}
          onToggle={toggle}
          onSelect={select}
          onDelete={doDelete}
          onAddChild={startTreeAdd}
          onMultiToggle={multiToggle}
          onDragStart={handleDragStart}
          onDragEnter={handleDragEnter}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onRename={doRename}
          onSubmitTreeAdd={submitTreeAdd}
          onCancelTreeAdd={() => { setTreeAddTo(null); setTreeAddName(''); }}
        />

        {/* RIGHT — Detay Paneli */}
        <NodeDetailPanel
          sel={sel}
          liveNode={liveNode}
          onlineMap={onlineMap}
          linkedAsset={linkedAsset}
          linkSearch={linkSearch}
          onLinkSearchChange={setLinkSearch}
          linkSearchResults={linkSearchResults}
          addChildName={addChildName}
          onAddChildNameChange={setAddChildName}
          payloadForm={payloadForm}
          onPayloadFormChange={setPayloadForm}
          payloadSaving={payloadSaving}
          onDelete={doDelete}
          onLink={doLink}
          onSubmitRightAdd={submitRightAdd}
          onSavePayload={savePayload}
          onSelectChild={select}
          onExpandNode={expand}
          onDeleteChild={doDelete}
        />
      </div>

      {/* BOTTOM — Değişiklik Geçmişi */}
      <AuditLogPanel
        showAudit={showAudit}
        onToggle={() => setShowAudit(v => !v)}
        auditData={auditData}
      />

      {/* Toast bildirimler */}
      <ToastStack toasts={toasts} />

    </div>
  );
}
