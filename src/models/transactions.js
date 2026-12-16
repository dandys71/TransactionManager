// Pomocná funkce pro náhodná ID (only for simulaci)
const generateId = (prefix) => `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

const nowIso = () => new Date().toISOString();

// In-memory store — ať get/list/cancel/refund umí najít vytvořené transakce
const transactions = new Map();

const save = (tx) => {
    transactions.set(tx.transactionId, tx);
    return tx;
};

const findById = (id) => transactions.get(id) || null;

const matchesFilters = (tx, filters = {}) => {
    if (filters.accountId && tx.accountId !== filters.accountId) return false;
    if (filters.institutionId && tx.institutionId && tx.institutionId !== filters.institutionId) return false;
    if (filters.userId && tx.userId && tx.userId !== filters.userId) return false;
    if (filters.dateFrom) {
        const from = new Date(filters.dateFrom);
        if (new Date(tx.createdAt) < from) return false;
    }
    if (filters.dateTo) {
        const to = new Date(`${filters.dateTo}T23:59:59.999Z`);
        if (new Date(tx.createdAt) > to) return false;
    }
    return true;
};

// Šablona pro novou transakci (createTransaction & createInternalTransfer)
export const createTransactionObject = (data, type = 'external') => {
    const scheduled = Boolean(data.scheduleAt);
    const tx = {
        transactionId: generateId('TXN'),
        accountId: data.fromAccountId,
        counterpartyAccount: type === 'internal' ? data.toAccountId : data.toAccountNumber,
        amount: data.amount,
        currency: data.currency || 'CZK',
        // OpenAPI: income | expense | transfer
        direction: type === 'internal' ? 'transfer' : 'expense',
        // OpenAPI: pending | posted | cancelled | refunded
        status: scheduled ? 'pending' : 'posted',
        vs: data.vs || '',
        ks: data.ks || '',
        ss: data.ss || '',
        note: data.note || '',
        scheduleAt: data.scheduleAt || null,
        createdAt: nowIso(),
        postedAt: scheduled ? null : nowIso()
    };
    return save(tx);
};

// Detail jedné transakce (getTransactionById)
export const createTransactionDetailObject = (id) => {
    const existing = findById(id);
    if (existing) return existing;

    // Demo fallback — ať endpoint něco vrátí i bez předchozího create
    return {
        transactionId: id,
        accountId: 'ACC-999',
        counterpartyAccount: 'CZ000111222333',
        amount: 1500,
        currency: 'CZK',
        direction: 'expense',
        status: 'posted',
        vs: '',
        ks: '',
        ss: '',
        note: 'Detail transakce z modelu',
        createdAt: nowIso(),
        postedAt: nowIso()
    };
};

// Seznam transakcí (listTransactions)
export const createTransactionListObject = (filters = {}) => {
    const page = filters.page || 1;
    const pageSize = filters.pageSize || 50;

    let items = [...transactions.values()].filter((tx) => matchesFilters(tx, filters));

    // Když je store prázdný, vrať demo data (starter)
    if (items.length === 0) {
        items = [
            {
                transactionId: generateId('TXN'),
                accountId: filters.accountId || 'ACC-001',
                counterpartyAccount: 'CZ110000000011111111',
                amount: 500,
                currency: 'CZK',
                direction: 'expense',
                status: 'posted',
                vs: '',
                ks: '',
                ss: '',
                note: '',
                createdAt: nowIso(),
                postedAt: nowIso()
            },
            {
                transactionId: generateId('TXN'),
                accountId: filters.accountId || 'ACC-001',
                counterpartyAccount: 'CZ220000000022222222',
                amount: 1200,
                currency: 'CZK',
                direction: 'income',
                status: 'posted',
                vs: '',
                ks: '',
                ss: '',
                note: '',
                createdAt: nowIso(),
                postedAt: nowIso()
            }
        ].filter((tx) => matchesFilters(tx, filters));
    }

    const total = items.length;
    const start = (page - 1) * pageSize;
    const paged = items.slice(start, start + pageSize);

    return {
        items: paged,
        total,
        page,
        pageSize
    };
};

// Refundace (refundTransaction)
export const createRefundObject = (transactionId, note) => {
    const existing = findById(transactionId);
    if (existing) {
        existing.status = 'refunded';
        existing.note = note || existing.note || 'Reversal / Refund';
        existing.postedAt = existing.postedAt || nowIso();
        return save(existing);
    }

    return {
        transactionId,
        accountId: 'ACC-999',
        counterpartyAccount: 'CZ000111222333',
        amount: 0,
        currency: 'CZK',
        direction: 'expense',
        status: 'refunded',
        vs: '',
        ks: '',
        ss: '',
        note: note || 'Reversal / Refund',
        createdAt: nowIso(),
        postedAt: nowIso(),
        refundedAt: nowIso()
    };
};

// Výpis (generateStatement)
export const createStatementObject = (data) => {
    return {
        accountId: data.accountId,
        dateFrom: data.dateFrom,
        dateTo: data.dateTo,
        format: data.format || 'PDF',
        url: `https://api.banka.cz/download/statement-${Date.now()}.${(data.format || 'pdf').toLowerCase()}`,
        createdAt: nowIso()
    };
};

// Čekající platby (getPending)
export const createPendingTransactionObject = (accountId, amount, note) => {
    const tx = {
        transactionId: generateId('TXN-PEND'),
        accountId: accountId || 'ACC-001',
        counterpartyAccount: 'CZ330000000033333333',
        amount,
        currency: 'CZK',
        direction: 'expense',
        status: 'pending',
        vs: '',
        ks: '',
        ss: '',
        note,
        createdAt: nowIso(),
        postedAt: null
    };
    return save(tx);
};

export const listPendingTransactions = (accountId) => {
    let items = [...transactions.values()].filter(
        (tx) => tx.status === 'pending' && (!accountId || tx.accountId === accountId)
    );

    if (items.length === 0) {
        items = [
            createPendingTransactionObject(accountId, 1500, 'Nájem'),
            createPendingTransactionObject(accountId, 299, 'Spotify')
        ].filter((tx) => !accountId || tx.accountId === accountId);
    }

    return { items, total: items.length };
};

// Zrušená platba (cancelPending)
export const createCancelledTransactionObject = (transactionId) => {
    const existing = findById(transactionId);
    if (existing) {
        if (existing.status !== 'pending') {
            const err = new Error('Transaction is not pending');
            err.statusCode = 400;
            err.code = 'NOT_PENDING';
            throw err;
        }
        existing.status = 'cancelled';
        existing.note = existing.note || 'Platba byla úspěšně zrušena';
        existing.updatedAt = nowIso();
        return save(existing);
    }

    return {
        transactionId,
        accountId: 'ACC-999',
        counterpartyAccount: '',
        amount: 0,
        currency: 'CZK',
        direction: 'expense',
        status: 'cancelled',
        vs: '',
        ks: '',
        ss: '',
        note: 'Platba byla úspěšně zrušena',
        createdAt: nowIso(),
        postedAt: null,
        updatedAt: nowIso()
    };
};
