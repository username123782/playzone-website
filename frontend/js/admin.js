/**
 * PlayZone - Admin panel behaviour (admin.html)
 * ---------------------------------------------------------------
 * Talks to the server API with the same session-cookie login the main
 * site uses. No inline event handlers: everything is wired up here with
 * addEventListener / event delegation, so the HTML stays pure content.
 */
(function () {
    'use strict';

    var API = '../backend/api/';
    var currentUser = null;

    /* ---------- small helpers ---------- */

    function $(id) { return document.getElementById(id); }

    /** Escape text before it is placed inside an innerHTML template. */
    function esc(value) {
        // The server already stores text HTML-escaped (e.g. &#39;), so a "&"
        // that starts an entity is left alone to avoid showing "&amp;#39;".
        return String(value === null || value === undefined ? '' : value)
            .replace(/&(?!(?:#\d+|#x[0-9a-fA-F]+|[a-zA-Z]+);)/g, '&amp;')
            .replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function fmtTime(t) { return t ? String(t).substring(0, 5) : ''; }

    function badge(text, cls) {
        return '<span class="badge badge-' + esc(cls) + '">' + esc(text) + '</span>';
    }

    function toast(msg) {
        var t = $('toast');
        t.textContent = msg;
        t.classList.add('show');
        setTimeout(function () { t.classList.remove('show'); }, 2500);
    }

    function emptyRow(cols, text) {
        return '<tr><td colspan="' + cols + '" class="empty-note">' + esc(text) + '</td></tr>';
    }

    /** fetch wrapper: always resolves to an object with a `success` flag. */
    async function api(path, opts) {
        opts = opts || {};
        var data;
        try {
            var res = await fetch(API + path, Object.assign({
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' }
            }, opts));
            try { data = await res.json(); } catch (e) { data = { success: false, message: 'Invalid server response' }; }
            data.status = res.status;
        } catch (networkError) {
            data = { success: false, message: 'Network error. Please check your connection.' };
        }
        return data;
    }

    /* ---------- authentication ---------- */

    async function doLogin() {
        var email = $('loginEmail').value.trim();
        var password = $('loginPassword').value;
        var errBox = $('loginError');
        errBox.textContent = '';

        if (!email || !password) {
            errBox.textContent = 'Enter your email and password.';
            return;
        }

        var result = await api('auth.php', {
            method: 'POST',
            body: JSON.stringify({ action: 'login', email: email, password: password })
        });

        if (!result.success) {
            errBox.textContent = result.message || 'Login failed.';
            return;
        }
        if (result.user.role !== 'admin') {
            errBox.textContent = 'This account is not an admin account.';
            return;
        }
        currentUser = result.user;
        showApp();
    }

    async function doLogout() {
        await api('auth.php', { method: 'POST', body: JSON.stringify({ action: 'logout' }) });
        currentUser = null;
        $('app').classList.add('is-hidden');
        $('loginScreen').classList.remove('is-hidden');
    }

    async function checkExistingSession() {
        var result = await api('auth.php?action=check_session', { method: 'GET' });
        if (result.success && result.user && result.user.role === 'admin') {
            currentUser = result.user;
            showApp();
        }
    }

    function showApp() {
        $('loginScreen').classList.add('is-hidden');
        $('app').classList.remove('is-hidden');
        $('whoAmI').textContent = currentUser.email + ' (admin)';
        loadStats();
        loadPendingPayments();
    }

    /* ---------- tabs ---------- */

    function switchTab(name) {
        document.querySelectorAll('.tab-btn').forEach(function (b) {
            var active = b.dataset.tab === name;
            b.classList.toggle('active', active);
            b.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        document.querySelectorAll('.panel').forEach(function (p) {
            p.classList.toggle('active', p.id === 'panel-' + name);
        });
        if (name === 'payments') loadPendingPayments();
        if (name === 'bookings') loadBookings();
        if (name === 'users') loadUsers();
        if (name === 'fields') loadFields();
    }

    /* ---------- data loaders ---------- */

    async function loadStats() {
        var result = await api('admin.php?resource=stats', { method: 'GET' });
        if (!result.success) { toast(result.message || 'Failed to load stats'); return; }
        var s = result.data;
        var cards = [
            ['Players', s.total_players],
            ['Owners', s.total_owners],
            ['Fields', s.total_fields],
            ['Total bookings', s.total_bookings],
            ['Pending', s.pending_bookings],
            ['Confirmed', s.confirmed_bookings],
            ['Cancelled', s.cancelled_bookings],
            ['Revenue (EGP)', s.total_revenue],
            ['Payments to review', s.pending_payment_reviews, s.pending_payment_reviews > 0],
            ['Owners to verify', s.pending_verifications, s.pending_verifications > 0],
            ['Suspended users', s.suspended_users, s.suspended_users > 0]
        ];
        $('statsGrid').innerHTML = cards.map(function (c) {
            return '<div class="stat-card' + (c[2] ? ' alert' : '') + '">' +
                '<div class="value">' + esc(c[1]) + '</div>' +
                '<div class="label">' + esc(c[0]) + '</div></div>';
        }).join('');
    }

    async function loadPendingPayments() {
        var result = await api('admin.php?resource=pending_payments', { method: 'GET' });
        var tbody = document.querySelector('#paymentsTable tbody');
        if (!result.success) { tbody.innerHTML = emptyRow(7, 'Failed to load'); return; }
        if (!result.data.length) { tbody.innerHTML = emptyRow(7, 'No payments waiting for review'); return; }

        tbody.innerHTML = result.data.map(function (b) {
            var proof = b.payment_proof_path
                ? '<a class="proof-link" href="../' + esc(b.payment_proof_path) + '" target="_blank" rel="noopener">View screenshot</a>'
                : '-';
            return '<tr>' +
                '<td>' + esc(b.player_name) + '<br><span class="muted-small">' + esc(b.player_email) + '</span></td>' +
                '<td>' + esc(b.field_name) + '</td>' +
                '<td>' + esc(b.booking_date) + '</td>' +
                '<td>' + fmtTime(b.start_time) + '-' + fmtTime(b.end_time) + '</td>' +
                '<td>' + esc(b.total_price) + ' EGP</td>' +
                '<td>' + proof + '</td>' +
                '<td class="row-actions">' +
                '<button type="button" class="btn-primary" data-action="review-payment" data-decision="approve" data-id="' + esc(b.id) + '">Approve</button>' +
                '<button type="button" class="btn-danger" data-action="review-payment" data-decision="reject" data-id="' + esc(b.id) + '">Reject</button>' +
                '</td></tr>';
        }).join('');
    }

    async function reviewPayment(bookingId, decision) {
        var result = await api('bookings.php?action=review_payment&id=' + encodeURIComponent(bookingId), {
            method: 'PUT',
            body: JSON.stringify({ decision: decision })
        });
        toast(result.message || (result.success ? 'Done' : 'Failed'));
        if (result.success) { loadPendingPayments(); loadStats(); }
    }

    async function loadBookings() {
        var status = $('bookingStatusFilter').value;
        var result = await api('admin.php?resource=bookings' + (status ? '&status=' + encodeURIComponent(status) : ''), { method: 'GET' });
        var tbody = document.querySelector('#bookingsTable tbody');
        if (!result.success) { tbody.innerHTML = emptyRow(9, 'Failed to load'); return; }
        if (!result.data.length) { tbody.innerHTML = emptyRow(9, 'No bookings'); return; }

        tbody.innerHTML = result.data.map(function (b) {
            return '<tr>' +
                '<td>#' + esc(b.id) + '</td>' +
                '<td>' + esc(b.field_name) + '</td>' +
                '<td>' + esc(b.player_name) + '</td>' +
                '<td>' + esc(b.owner_name) + '</td>' +
                '<td>' + esc(b.booking_date) + '</td>' +
                '<td>' + fmtTime(b.start_time) + '-' + fmtTime(b.end_time) + '</td>' +
                '<td>' + esc(b.total_price) + ' EGP</td>' +
                '<td>' + badge(b.status, b.status) + '</td>' +
                '<td>' + badge(b.payment_status, b.payment_status) + '</td></tr>';
        }).join('');
    }

    async function loadUsers() {
        var result = await api('admin.php?resource=users', { method: 'GET' });
        var tbody = document.querySelector('#usersTable tbody');
        if (!result.success) { tbody.innerHTML = emptyRow(8, 'Failed to load'); return; }

        tbody.innerHTML = result.data.map(function (u) {
            var active = Number(u.is_active) === 1;
            var action = u.id === currentUser.id
                ? '<span class="muted-small">(you)</span>'
                : '<button type="button" class="btn-outline" data-action="toggle-user" data-id="' + esc(u.id) + '" data-make-active="' + (active ? 'false' : 'true') + '">' +
                (active ? 'Suspend' : 'Reactivate') + '</button>';
            var verify = '';
            if (u.role === 'owner') {
                verify = badge(u.verification_status, u.verification_status === 'verified' ? 'active' : (u.verification_status === 'rejected' ? 'inactive' : 'pending')) + '<br>';
                if (Number(u.has_id_document)) {
                    verify += '<a class="proof-link" target="_blank" rel="noopener" href="' + API + 'admin.php?resource=verification_file&user_id=' + esc(u.id) + '&type=id">ID</a> ';
                }
                if (Number(u.has_contract_document)) {
                    verify += '<a class="proof-link" target="_blank" rel="noopener" href="' + API + 'admin.php?resource=verification_file&user_id=' + esc(u.id) + '&type=contract">Contract</a><br>';
                }
                if (u.verification_status !== 'verified') {
                    verify += '<button type="button" class="btn-primary" data-action="set-verification" data-status="verified" data-id="' + esc(u.id) + '">Verify</button> ';
                }
                if (u.verification_status !== 'rejected') {
                    verify += '<button type="button" class="btn-danger" data-action="set-verification" data-status="rejected" data-id="' + esc(u.id) + '">Reject</button>';
                }
            } else {
                verify = '<span class="muted-small">-</span>';
            }
            return '<tr>' +
                '<td>' + esc(u.full_name) + '</td>' +
                '<td>' + esc(u.email) + '</td>' +
                '<td>' + esc(u.role) + '</td>' +
                '<td>' + (esc(u.phone) || '-') + '</td>' +
                '<td>' + verify + '</td>' +
                '<td>' + badge(active ? 'active' : 'suspended', active ? 'active' : 'inactive') + '</td>' +
                '<td>' + esc((u.created_at || '').substring(0, 10)) + '</td>' +
                '<td>' + action + '</td></tr>';
        }).join('');
    }

    async function toggleUserActive(userId, makeActive) {
        var result = await api('admin.php?action=set_user_active', {
            method: 'PUT',
            body: JSON.stringify({ user_id: Number(userId), is_active: makeActive })
        });
        toast(result.message || (result.success ? 'Updated' : 'Failed'));
        if (result.success) { loadUsers(); loadStats(); }
    }

    async function setVerification(userId, status) {
        var result = await api('admin.php?action=set_verification', {
            method: 'PUT',
            body: JSON.stringify({ user_id: Number(userId), status: status })
        });
        toast(result.message || (result.success ? 'Updated' : 'Failed'));
        if (result.success) { loadUsers(); loadStats(); }
    }

    async function loadFields() {
        var result = await api('fields.php?limit=100', { method: 'GET' });
        var tbody = document.querySelector('#fieldsTable tbody');
        if (!result.success) { tbody.innerHTML = emptyRow(7, 'Failed to load'); return; }
        if (!result.data.length) { tbody.innerHTML = emptyRow(7, 'No fields yet'); return; }

        tbody.innerHTML = result.data.map(function (f) {
            var available = Number(f.is_available) === 1;
            return '<tr>' +
                '<td>' + esc(f.name) + '</td>' +
                '<td>' + (esc(f.owner_name) || '-') + '</td>' +
                '<td>' + (esc(f.location) || '-') + '</td>' +
                '<td>' + esc(f.price_per_hour) + ' EGP</td>' +
                '<td>' + esc(f.max_booking_hours || 8) + 'h</td>' +
                '<td>' + badge(available ? 'active' : 'suspended', available ? 'active' : 'inactive') + '</td>' +
                '<td><button type="button" class="btn-danger" data-action="delete-field" data-id="' + esc(f.id) + '">Delete</button></td></tr>';
        }).join('');
    }

    async function deleteField(fieldId) {
        if (!window.confirm('Delete this field? This cannot be undone.')) return;
        var result = await api('fields.php', {
            method: 'POST',
            body: JSON.stringify({ action: 'delete', field_id: Number(fieldId) })
        });
        toast(result.message || (result.success ? 'Deleted' : 'Failed'));
        if (result.success) { loadFields(); loadStats(); }
    }

    /* ---------- event wiring (replaces inline onclick="" attributes) ---------- */

    $('adminLoginForm').addEventListener('submit', function (e) { e.preventDefault(); doLogin(); });
    $('logoutBtn').addEventListener('click', doLogout);
    $('bookingStatusFilter').addEventListener('change', loadBookings);

    $('adminTabs').addEventListener('click', function (e) {
        var btn = e.target.closest('.tab-btn');
        if (btn) switchTab(btn.dataset.tab);
    });

    // One delegated listener handles every action button rendered into the tables.
    document.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-action]');
        if (!btn) return;
        var id = btn.dataset.id;
        switch (btn.dataset.action) {
            case 'review-payment': reviewPayment(id, btn.dataset.decision); break;
            case 'toggle-user': toggleUserActive(id, btn.dataset.makeActive === 'true'); break;
            case 'set-verification': setVerification(id, btn.dataset.status); break;
            case 'delete-field': deleteField(id); break;
        }
    });

    checkExistingSession();
})();
