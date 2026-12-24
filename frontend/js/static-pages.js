/**
 * PlayZone - behaviour for the static pages (about.html, contact.html)
 * ---------------------------------------------------------------
 *  1. Mobile navigation toggle (same class names as the main interface).
 *  2. Contact form: client-side validation, then the visitor's own e-mail
 *     program is opened with the message pre-filled (mailto:), because the
 *     site has no mail-sending service of its own.
 */
(function () {
    'use strict';

    var CONTACT_EMAIL = 'info@playzone.com';

    // ---- 1. mobile menu ----
    var toggle = document.getElementById('navbarToggle');
    var menu = document.getElementById('navbarMenu');
    if (toggle && menu) {
        toggle.addEventListener('click', function () {
            var open = menu.classList.toggle('active');
            toggle.classList.toggle('active', open);
            toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        });
    }

    // Keep the Owner Dashboard link visible while browsing static pages.
    var apiBase = window.API_BASE_URL || '../backend/api';
    fetch(apiBase + '/auth.php?action=check_session', { credentials: 'include' })
        .then(function (response) { return response.json(); })
        .then(function (data) {
            var showOwnerLink = data && data.success && data.user &&
                (data.user.role === 'owner' || data.user.role === 'admin');
            var item = document.getElementById('navOwnerDashboardItem');
            var link = document.getElementById('navOwnerDashboard');
            if (item) {
                item.style.display = showOwnerLink ? 'flex' : 'none';
                item.classList.toggle('is-hidden', !showOwnerLink);
            }
            if (link) {
                link.style.display = showOwnerLink ? 'flex' : 'none';
                link.classList.toggle('is-hidden', !showOwnerLink);
            }
        })
        .catch(function () {
            var item = document.getElementById('navOwnerDashboardItem');
            var link = document.getElementById('navOwnerDashboard');
            if (item) item.style.display = 'none';
            if (link) link.style.display = 'none';
        });

    // ---- 3. reset-password form (reset-password.html) ----
    var resetForm = document.getElementById('resetForm');
    if (resetForm) {
        var resetFeedback = document.getElementById('resetFeedback');
        var token = new URLSearchParams(window.location.search).get('token') || '';
        var showReset = function (message, isError) {
            resetFeedback.textContent = message;
            resetFeedback.classList.toggle('is-error', !!isError);
            resetFeedback.classList.toggle('is-success', !isError);
        };
        if (!/^[a-f0-9]{64}$/.test(token)) {
            showReset('This reset link is not valid. Please request a new one from the login window.', true);
        }
        resetForm.addEventListener('submit', function (event) {
            event.preventDefault();
            var p1 = document.getElementById('resetPassword').value;
            var p2 = document.getElementById('resetPassword2').value;
            if (!/^[a-f0-9]{64}$/.test(token)) { showReset('This reset link is not valid.', true); return; }
            if (p1.length < 6) { showReset('Password must be at least 6 characters.', true); return; }
            if (p1 !== p2) { showReset('The two passwords do not match.', true); return; }
            fetch((window.API_BASE_URL || '../backend/api') + '/auth.php', {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'reset_password', token: token, password: p1 })
            }).then(function (res) { return res.json(); }).then(function (data) {
                showReset(data.message || (data.success ? 'Password changed.' : 'Could not change the password.'), !data.success);
                if (data.success) {
                    resetForm.reset();
                    setTimeout(function () { window.location.href = 'index.html'; }, 2500);
                }
            }).catch(function () {
                showReset('Network error. Please try again.', true);
            });
        });
    }

    // ---- 2. contact form ----
    var form = document.getElementById('contactForm');
    if (!form) return;

    var feedback = document.getElementById('contactFeedback');

    function show(message, isError) {
        feedback.textContent = message;
        feedback.classList.toggle('is-error', !!isError);
        feedback.classList.toggle('is-success', !isError);
    }

    form.addEventListener('submit', function (event) {
        event.preventDefault();

        var name = document.getElementById('contactName').value.trim();
        var email = document.getElementById('contactEmail').value.trim();
        var message = document.getElementById('contactMessage').value.trim();

        if (name.length < 2) { show('Please enter your name.', true); return; }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { show('Please enter a valid email address.', true); return; }
        if (message.length < 10) { show('Your message should be at least 10 characters long.', true); return; }

        var subject = encodeURIComponent('PlayZone enquiry from ' + name);
        var body = encodeURIComponent(message + '\n\n- ' + name + ' (' + email + ')');
        window.location.href = 'mailto:' + CONTACT_EMAIL + '?subject=' + subject + '&body=' + body;
        show('Thank you! Your email program should open with the message ready to send.', false);
        form.reset();
    });
})();

/* About page: platform figures, exchanged as XML */
(function () {
    'use strict';
    var box = document.getElementById('platformStats');
    if (!box) return;

    fetch((window.API_BASE_URL || '../backend/api') + '/stats.php')
        .then(function (response) {
            if (!response.ok) throw new Error('HTTP ' + response.status);
            return response.text();
        })
        .then(function (text) {
            var doc = new DOMParser().parseFromString(text, 'application/xml');
            if (doc.getElementsByTagName('parsererror').length) throw new Error('Invalid XML');
            var parts = Array.prototype.map.call(doc.getElementsByTagName('sport'), function (sport) {
                return sport.getElementsByTagName('fields')[0].textContent + ' ' + sport.getAttribute('name');
            });
            box.textContent = 'Fields available now: ' + parts.join(', ') + '.';
        })
        .catch(function () { box.textContent = ''; });
})();
