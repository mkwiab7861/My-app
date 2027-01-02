import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  Copy,
  ExternalLink,
  Gift,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  DEFAULT_DEPOSIT_INVITE_CODE,
  DEFAULT_DEPOSIT_INVITE_URL,
  DEFAULT_REQUIRED_DEPOSIT_AMOUNT,
  DepositGateClaim,
  DepositGateStatus,
  Product,
} from '../types/store';
import {
  AppsScriptTemplate,
  decideDepositGateClaimAsAdmin,
  deleteDepositClaimAsAdmin,
  DepositGateServerConfig,
  fetchAdminWebhookReceipts,
  fetchAppsScriptTemplate,
  fetchDepositGateServerConfig,
  toggleProductDepositGateInFirestore,
  WebhookReceipt,
} from '../services/depositGateStore';

interface AdminDepositGateTabProps {
  claims: DepositGateClaim[];
  products: Product[];
  adminEmail: string;
  onNotify: (message: string) => void;
}

export function AdminDepositGateTab({
  claims,
  products,
  adminEmail,
  onNotify,
}: AdminDepositGateTabProps) {
  const [filter, setFilter] = useState<'ALL' | DepositGateStatus>('PENDING_VERIFICATION');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [togglingProdId, setTogglingProdId] = useState<string | null>(null);
  const [bulkToggling, setBulkToggling] = useState(false);
  const [rejectDrafts, setRejectDrafts] = useState<Record<string, string>>({});
  const [rejectOpenId, setRejectOpenId] = useState<string | null>(null);
  const [webhookReceipts, setWebhookReceipts] = useState<Record<string, WebhookReceipt>>({});
  const [serverConfig, setServerConfig] = useState<DepositGateServerConfig | null>(null);
  const [showGuide, setShowGuide] = useState(false);
  const [template, setTemplate] = useState<AppsScriptTemplate | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadMeta = async () => {
    const [cfg, receipts] = await Promise.all([
      fetchDepositGateServerConfig(),
      fetchAdminWebhookReceipts(),
    ]);
    if (cfg) setServerConfig(cfg);
    const map: Record<string, WebhookReceipt> = {};
    for (const r of receipts) {
      map[r.claimId] = r;
    }
    setWebhookReceipts(map);
  };

  useEffect(() => {
    void loadMeta();
  }, []);

  useEffect(() => {
    if (showGuide && !template) {
      void fetchAppsScriptTemplate().then((t) => {
        if (t) setTemplate(t);
      });
    }
  }, [showGuide, template]);

  const counts = useMemo(() => {
    const pending = claims.filter((c) => c.status === 'PENDING_VERIFICATION').length;
    const verified = claims.filter((c) => c.status === 'VERIFIED').length;
    const rejected = claims.filter((c) => c.status === 'REJECTED').length;
    return { all: claims.length, pending, verified, rejected };
  }, [claims]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return claims.filter((c) => {
      if (filter !== 'ALL' && c.status !== filter) return false;
      if (!q) return true;
      return (
        c.id.toLowerCase().includes(q) ||
        c.platformUid.toLowerCase().includes(q) ||
        c.productTitle.toLowerCase().includes(q) ||
        c.userEmailOrPhone.toLowerCase().includes(q) ||
        c.inviteCode.toLowerCase().includes(q) ||
        (c.transactionRef || '').toLowerCase().includes(q)
      );
    });
  }, [claims, filter, search]);

  const handleCopy = async (text: string, key: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // ignore
    }
    setCopiedKey(key);
    onNotify(`${label} copied!`);
    window.setTimeout(() => setCopiedKey(null), 1600);
  };

  const handleApprove = async (claim: DepositGateClaim) => {
    const receipt = webhookReceipts[claim.id];
    setBusyId(claim.id);
    try {
      await decideDepositGateClaimAsAdmin({
        claim,
        decision: 'APPROVE',
        verifiedByEmail: adminEmail || 'Admin',
        source: receipt?.status === 'VERIFIED' ? receipt.source : 'admin',
      });
      onNotify(`Approved ${claim.platformUid} & unlocked "${claim.productTitle}"!`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Approval failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (claim: DepositGateClaim) => {
    const reason = (rejectDrafts[claim.id] || '').trim();
    if (!reason) {
      onNotify('Please enter a rejection reason first.');
      return;
    }
    setBusyId(claim.id);
    try {
      await decideDepositGateClaimAsAdmin({
        claim,
        decision: 'REJECT',
        verifiedByEmail: adminEmail || 'Admin',
        reason,
      });
      setRejectOpenId(null);
      setRejectDrafts((prev) => ({ ...prev, [claim.id]: '' }));
      onNotify(`Rejected claim ${claim.id}. User can re-submit.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Rejection failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (claim: DepositGateClaim) => {
    setBusyId(claim.id);
    try {
      await deleteDepositClaimAsAdmin(claim.id);
      onNotify(`Deleted claim ${claim.id}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleProduct = async (product: Product) => {
    setTogglingProdId(product.id);
    const nextEnabled = !product.depositGateEnabled;
    try {
      await toggleProductDepositGateInFirestore({
        productId: product.id,
        enabled: nextEnabled,
        requiredDepositAmount:
          product.requiredDepositAmount || DEFAULT_REQUIRED_DEPOSIT_AMOUNT,
        inviteUrl: product.depositInviteUrl || DEFAULT_DEPOSIT_INVITE_URL,
        inviteCode: product.depositInviteCode || DEFAULT_DEPOSIT_INVITE_CODE,
      });
      onNotify(
        nextEnabled
          ? `Invite Gate ON for "${product.title}" (2,000 · ${product.depositInviteCode || DEFAULT_DEPOSIT_INVITE_CODE})`
          : `Invite Gate OFF for "${product.title}"`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Could not update product gate.'
      );
    } finally {
      setTogglingProdId(null);
    }
  };

  const handleEnableAllPaid = async () => {
    const targets = products.filter((p) => !p.isFree && !p.depositGateEnabled);
    if (targets.length === 0) {
      onNotify('All paid products already have Invite Gate enabled!');
      return;
    }
    setBulkToggling(true);
    try {
      for (const p of targets) {
        await toggleProductDepositGateInFirestore({
          productId: p.id,
          enabled: true,
          requiredDepositAmount:
            p.requiredDepositAmount || DEFAULT_REQUIRED_DEPOSIT_AMOUNT,
          inviteUrl: p.depositInviteUrl || DEFAULT_DEPOSIT_INVITE_URL,
          inviteCode: p.depositInviteCode || DEFAULT_DEPOSIT_INVITE_CODE,
        });
      }
      onNotify(`Enabled Invite Gate on ${targets.length} paid products!`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Could not enable all paid products.'
      );
    } finally {
      setBulkToggling(false);
    }
  };

  const enabledProductsCount = products.filter((p) => p.depositGateEnabled).length;

  return (
    <div className="space-y-5">
      {/* Header Summary */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
              <Gift className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-bold text-base text-slate-900">
                Deposit-Gated Invite Unlock Queue
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Verify invite code <span className="font-mono font-bold text-slate-800">{DEFAULT_DEPOSIT_INVITE_CODE}</span> &amp; deposit ≥{' '}
                <strong className="text-slate-800">{DEFAULT_REQUIRED_DEPOSIT_AMOUNT.toLocaleString('en-US')}</strong> before unlocking the linked product.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              void loadMeta();
              onNotify('Refreshed verification receipts.');
            }}
            className="min-h-[38px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Sync Receipts</span>
          </button>
        </div>

        {/* Status Pills */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[
            { id: 'PENDING_VERIFICATION' as const, label: 'Pending Review', val: counts.pending, tone: 'text-amber-700 bg-amber-50 border-amber-200' },
            { id: 'VERIFIED' as const, label: 'Verified & Unlocked', val: counts.verified, tone: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
            { id: 'REJECTED' as const, label: 'Rejected', val: counts.rejected, tone: 'text-rose-700 bg-rose-50 border-rose-200' },
            { id: 'ALL' as const, label: 'Total Claims', val: counts.all, tone: 'text-slate-700 bg-slate-50 border-slate-200' },
          ].map((stat) => (
            <button
              key={stat.id}
              type="button"
              onClick={() => setFilter(stat.id)}
              className={`rounded-xl border px-3 py-2.5 text-left transition-all ${stat.tone} ${
                filter === stat.id ? 'ring-2 ring-teal-500/40 shadow-xs' : 'opacity-85 hover:opacity-100'
              }`}
            >
              <p className="text-[11px] font-semibold">{stat.label}</p>
              <p className="font-display font-extrabold text-xl tabular-nums mt-0.5">
                {stat.val}
              </p>
            </button>
          ))}
        </div>

        {/* Search + Sync Status */}
        <div className="flex flex-col sm:flex-row gap-2 sm:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search UID, email, product, TX ref, claim ID..."
              className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-teal-600 focus:outline-none text-xs sm:text-sm"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span
              className={`px-2.5 py-1 rounded-lg border font-semibold ${
                serverConfig?.externalApiConfigured
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-slate-100 border-slate-200 text-slate-600'
              }`}
            >
              API Sync: {serverConfig?.externalApiConfigured ? 'Connected' : 'Manual Mode'}
            </span>
            <span
              className={`px-2.5 py-1 rounded-lg border font-semibold ${
                serverConfig?.webhookConfigured
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-slate-100 border-slate-200 text-slate-600'
              }`}
            >
              Webhook: {serverConfig?.webhookConfigured ? 'Active' : 'Secret Unset'}
            </span>
          </div>
        </div>
      </div>

      {/* Quick-Enable Products Panel */}
      <div className="bg-white rounded-2xl border border-amber-200 p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display font-bold text-sm text-slate-900">
              Linked Products — Quick Toggle ({enabledProductsCount}/{products.length} Active)
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Tap any product below to show or hide the <strong>Unlock / Buy via Invite</strong> button instantly. Existing prices and buy rates stay untouched.
            </p>
          </div>
          <button
            type="button"
            disabled={bulkToggling}
            onClick={() => void handleEnableAllPaid()}
            className="min-h-[36px] px-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 text-xs font-extrabold shrink-0 inline-flex items-center gap-1.5"
          >
            {bulkToggling && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Enable All Paid Products</span>
          </button>
        </div>

        {enabledProductsCount === 0 && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900 font-medium">
            Abhi kisi product par Invite Gate ON nahi hai — neeche se kisi product par tap karein (ya <strong>Enable All Paid Products</strong> dabayein) taake store par <strong>Unlock / Buy via Invite</strong> button foran dikh jaye.
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-60 overflow-y-auto pr-0.5">
          {products.map((prod) => {
            const isOn = Boolean(prod.depositGateEnabled);
            const busy = togglingProdId === prod.id || bulkToggling;
            return (
              <button
                key={prod.id}
                type="button"
                disabled={busy}
                onClick={() => void handleToggleProduct(prod)}
                className={`rounded-xl border px-3 py-2 text-left flex items-center justify-between gap-2 transition-all disabled:opacity-60 ${
                  isOn
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-amber-50 hover:border-amber-200'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold truncate">{prod.title}</p>
                  <p className="text-[10px] font-mono text-slate-500">
                    {prod.isFree
                      ? 'FREE'
                      : `Rs ${Math.round(prod.pricePkr).toLocaleString('en-PK')} PKR`}{' '}
                    ·{' '}
                    {isOn
                      ? `Gate: ${prod.requiredDepositAmount || DEFAULT_REQUIRED_DEPOSIT_AMOUNT}`
                      : 'Gate Off'}
                  </p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold shrink-0 ${
                    isOn
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {togglingProdId === prod.id ? '...' : isOn ? 'ON' : 'OFF'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Claims Queue List */}
      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center">
          <ShieldCheck className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-700">
            No deposit-gate claims in this view.
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Enable &ldquo;Deposit-Gated Unlock&rdquo; on any product inside the Products tab to start receiving claims here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((claim) => {
            const receipt = webhookReceipts[claim.id];
            const isBusy = busyId === claim.id;
            const depositOk = claim.claimedDepositAmount >= claim.requiredDepositAmount;

            return (
              <div
                key={claim.id}
                className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wide ${
                          claim.status === 'VERIFIED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : claim.status === 'REJECTED'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {claim.status === 'VERIFIED' ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : claim.status === 'REJECTED' ? (
                          <XCircle className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        <span>{claim.status}</span>
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">
                        {claim.id}
                      </span>
                      {receipt && (
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                            receipt.status === 'VERIFIED'
                              ? 'bg-cyan-50 border-cyan-300 text-cyan-800'
                              : 'bg-rose-50 border-rose-200 text-rose-700'
                          }`}
                        >
                          {receipt.source.toUpperCase()}: {receipt.status}
                        </span>
                      )}
                    </div>
                    <h3 className="font-display font-bold text-sm text-slate-900 truncate">
                      {claim.productTitle}
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Submitted {new Date(claim.createdAt).toLocaleString()} · Attempt #{claim.attemptCount}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleDelete(claim)}
                    aria-label="Delete claim"
                    className="w-8 h-8 rounded-lg border border-slate-200 text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Details Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs bg-slate-50 border border-slate-200/80 rounded-xl p-3">
                  <div>
                    <p className="text-[10px] text-slate-500">Platform UID</p>
                    <p className="font-mono font-bold text-slate-900 truncate">
                      {claim.platformUid}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500">Invite Code</p>
                    <p className="font-mono font-bold text-teal-700">
                      {claim.inviteCode}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500">
                      Deposit (Req ≥ {claim.requiredDepositAmount})
                    </p>
                    <p
                      className={`font-mono font-extrabold ${
                        depositOk ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {claim.claimedDepositAmount.toLocaleString('en-US')}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500">User Contact</p>
                    <p className="font-medium text-slate-800 truncate">
                      {claim.userEmailOrPhone}
                    </p>
                  </div>
                  {claim.transactionRef && (
                    <div className="col-span-2 sm:col-span-4 pt-1 border-t border-slate-200/70">
                      <span className="text-[10px] text-slate-500 mr-1.5">TX Ref:</span>
                      <span className="font-mono text-xs text-slate-800">
                        {claim.transactionRef}
                      </span>
                    </div>
                  )}
                </div>

                {claim.screenshotUrl && (
                  <div className="flex items-center gap-3 bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                    <img
                      src={claim.screenshotUrl}
                      alt="Deposit proof screenshot"
                      className="w-16 h-16 rounded-lg object-cover border border-slate-200 shrink-0"
                    />
                    <div className="min-w-0 text-xs">
                      <p className="font-semibold text-slate-800">
                        Screenshot Proof Attached
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Verify FutureWorldGM UID &amp; deposit amount before approving.
                      </p>
                    </div>
                  </div>
                )}

                {claim.status === 'REJECTED' && claim.rejectionReason && (
                  <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                    <strong>Rejection Reason:</strong> {claim.rejectionReason}
                  </p>
                )}

                {claim.status === 'VERIFIED' && claim.unlockedDownloadUrl && (
                  <div className="flex items-center justify-between gap-2 text-xs bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                    <span className="text-emerald-800 font-semibold truncate">
                      Unlocked Link Granted · {claim.verifiedBy || 'Admin'}
                    </span>
                    <a
                      href={claim.unlockedDownloadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:underline shrink-0"
                    >
                      <span>Open</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}

                {/* Actions */}
                {claim.status !== 'VERIFIED' && (
                  <div className="space-y-2 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy || !depositOk}
                        onClick={() => void handleApprove(claim)}
                        className="flex-1 min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5"
                      >
                        {isBusy ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4" />
                        )}
                        <span>Approve &amp; Unlock Product</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          setRejectOpenId((prev) =>
                            prev === claim.id ? null : claim.id
                          )
                        }
                        className="min-h-[42px] px-4 rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5"
                      >
                        <XCircle className="w-4 h-4" />
                        <span>Reject</span>
                      </button>
                    </div>

                    {rejectOpenId === claim.id && (
                      <div className="flex flex-col sm:flex-row gap-2 bg-rose-50 border border-rose-200 rounded-xl p-2.5">
                        <input
                          type="text"
                          value={rejectDrafts[claim.id] || ''}
                          onChange={(e) =>
                            setRejectDrafts((prev) => ({
                              ...prev,
                              [claim.id]: e.target.value,
                            }))
                          }
                          placeholder="Reason (e.g., Deposit under FWG01864811 not found yet)"
                          className="flex-1 min-h-[38px] px-3 rounded-lg border border-rose-200 bg-white text-xs focus:outline-none focus:border-rose-500"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleReject(claim)}
                          className="min-h-[38px] px-3.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shrink-0"
                        >
                          Confirm Reject
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Setup Guide, API Contract & Google Apps Script Template */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowGuide((v) => !v)}
          className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 transition-colors"
        >
          <div className="flex items-center gap-2">
            <Code2 className="w-4 h-4 text-teal-600 shrink-0" />
            <span className="font-display font-bold text-sm text-slate-900">
              Setup Guide, Webhook API Contract &amp; Google Apps Script Template
            </span>
          </div>
          {showGuide ? (
            <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
          )}
        </button>

        {showGuide && (
          <div className="px-4 sm:px-5 pb-5 pt-2 border-t border-slate-100 space-y-4 text-xs text-slate-700">
            <div className="rounded-xl bg-teal-50/70 border border-teal-200 p-3.5 space-y-1.5 leading-relaxed">
              <p className="font-bold text-teal-900">
                How to Attach Any Product to the Invite Gate
              </p>
              <ol className="list-decimal list-inside space-y-1 text-teal-900/90">
                <li>Open <strong>Products</strong> tab → click <strong>Edit</strong> (or <strong>Add Product</strong>).</li>
                <li>Enable <strong>Deposit-Gated Unlock (Invite Gate)</strong>.</li>
                <li>
                  Confirm <strong>Required Deposit</strong> (default <code className="bg-white px-1 rounded">2000</code>), <strong>Invite Code</strong> (<code className="bg-white px-1 rounded">{DEFAULT_DEPOSIT_INVITE_CODE}</code>), and <strong>Invite URL</strong> (<code className="bg-white px-1 rounded">{DEFAULT_DEPOSIT_INVITE_URL}</code>).
                </li>
                <li>Save product — cards &amp; detail pages immediately show <strong>Unlock / Buy via Invite</strong> without touching your existing price or buy rates!</li>
              </ol>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold text-slate-900">Webhook API Endpoint (Automated Verification)</p>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy(
                      `POST /api/deposit-gate/webhook\nHeader: X-Deposit-Webhook-Secret: <YOUR_SECRET>\nBody: {"claimId":"DGC-...","userId":"...","productId":"...","inviteCode":"${DEFAULT_DEPOSIT_INVITE_CODE}","platformUid":"123456","depositAmount":2000,"requiredDepositAmount":2000,"status":"VERIFIED"}`,
                      'webhook',
                      'Webhook contract'
                    )
                  }
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold inline-flex items-center gap-1"
                >
                  {copiedKey === 'webhook' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  <span>Copy</span>
                </button>
              </div>
              <pre className="p-3 rounded-xl bg-slate-950 text-cyan-100 font-mono text-[10px] sm:text-[11px] overflow-x-auto leading-relaxed">
{`POST /api/deposit-gate/webhook
Header: X-Deposit-Webhook-Secret: <DEPOSIT_GATE_WEBHOOK_SECRET>
Content-Type: application/json

{
  "claimId": "DGC-270102-a1b2c3d4e5f60708",
  "userId": "<storeUserId>",
  "productId": "<productId>",
  "inviteCode": "${DEFAULT_DEPOSIT_INVITE_CODE}",
  "platformUid": "12345678",
  "depositAmount": 2000,
  "requiredDepositAmount": 2000,
  "status": "VERIFIED"
}`}
              </pre>
            </div>

            {template && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-slate-900">
                    Optional Google Apps Script (Sheet: <code>{template.sheetName}</code>)
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleCopy(template.code, 'gas', 'Apps Script Code.gs')}
                    className="px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                  >
                    {copiedKey === 'gas' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>Copy Code.gs</span>
                  </button>
                </div>
                <pre className="p-3 rounded-xl bg-slate-950 text-slate-100 font-mono text-[10px] max-h-64 overflow-auto leading-relaxed">
                  {template.code}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
