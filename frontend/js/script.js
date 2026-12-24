// ============================================
// PlayZone - Football Field Booking System
// Complete JavaScript Implementation
// ============================================

// ===== GLOBAL STATE MANAGEMENT =====
const AppState = {
    // Current application state
    currentPage: 'homePage',
    currentFieldId: null,
    currentDashboardTab: 'dashboard',
    user: null,
    bookings: [],
    fields: [],
    currentField: null,

    // Event system for state changes
    _listeners: {},

    // State management methods
    setCurrentPage: function (pageId) {
        this.currentPage = pageId;
        this.dispatchStateChange('pageChanged', { pageId });
    },

    setCurrentField: function (fieldId) {
        this.currentFieldId = fieldId;
        this.dispatchStateChange('fieldChanged', { fieldId });
    },

    setUser: function (userData) {
        this.user = userData;
        this.dispatchStateChange('userChanged', { user: userData });
    },

    addEventListener: function (event, callback) {
        if (!this._listeners[event]) {
            this._listeners[event] = [];
        }
        this._listeners[event].push(callback);
    },

    dispatchStateChange: function (event, data) {
        if (this._listeners[event]) {
            this._listeners[event].forEach(callback => callback(data));
        }
    }
};

// ===== API MODULE =====
const API = {
    // Environment-aware baseURL: uses local backend during development
    // Allow explicit override from index.html via `window.API_BASE_URL` for easy testing
    baseURL: (function () {
        if (window.API_BASE_URL) {
            return window.API_BASE_URL;
        }
        const host = window.location.hostname;
        const protocol = window.location.protocol;
        // If we are on a tunnel or any specific host, try to guess the backend path
        // Default to a relative path which is safest for tunnels
        return '../backend/api';
    })(),

    // Log resolved baseURL for debugging
    __logBase: (function () { console.info('API baseURL =', (window.API_BASE_URL || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') ? (window.API_BASE_URL || 'http://localhost/playzone/backend/api') : 'https://yourdomain.com/api'); return true; })(),

    // Generic request handler
    async request(endpoint, method = 'GET', data = null) {
        // Allow endpoint to be a full URL
        const url = /^https?:\/\//i.test(endpoint) ? endpoint : `${this.baseURL.replace(/\/$/, '')}/${endpoint.replace(/^\/+/, '')}`;
        const options = {
            method,
            headers: {
                'Content-Type': 'application/json',
            },
            credentials: 'include'
        };

        if (data && (method === 'POST' || method === 'PUT')) {
            if (data instanceof FormData) {
                // Let browser set Content-Type for FormData
                delete options.headers['Content-Type'];
                options.body = data;
            } else {
                options.body = JSON.stringify(data);
            }
        }

        try {
            const response = await fetch(url, options);
            const result = await response.json();

            if (!result.success && result.message === 'Please login to access') {
                this.showLoginModal();
                return null;
            }

            return result;
        } catch (error) {
            console.error('API Request failed', method, url, error);
            return {
                success: false,
                message: 'Network error. Please check your connection. ' + (error && error.message ? error.message : '')
            };
        }
    },

    // Auth endpoints
    // "remember" is sent so the server can lengthen the session when it supports it
    async login(email, password, remember = false) {
        return await this.request('auth.php', 'POST', {
            action: 'login',
            email,
            password,
            remember
        });
    },

    // Asks the server to e-mail a reset link (server support is added later)
    async forgotPassword(email) {
        return await this.request('auth.php', 'POST', {
            action: 'forgot_password',
            email
        });
    },

    async register(userData) {
        if (userData instanceof FormData) {
            userData.append('action', 'register');
            return await this.request('auth.php', 'POST', userData);
        }
        return await this.request('auth.php', 'POST', {
            action: 'register',
            ...userData
        });
    },

    async logout() {
        return await this.request('auth.php', 'POST', {
            action: 'logout'
        });
    },

    async checkSession() {
        return await this.request('auth.php?action=check_session');
    },

    // Fields endpoints
    async getFields(filters = {}) {
        const queryString = new URLSearchParams(filters).toString();
        return await this.request(`fields.php?${queryString}`);
    },

    async getFieldDetails(fieldId) {
        return await this.request(`fields.php?id=${fieldId}`);
    },

    async createField(fieldData) {
        // default create action
        return await this.request('fields.php', 'POST', { action: 'create', ...fieldData });
    },

    async addField(fieldData) {
        return await this.createField(fieldData);
    },

    // Bookings endpoints
    async createBooking(bookingData) {
        return await this.request('bookings.php', 'POST', bookingData);
    },

    async getBookings(status = null) {
        const endpoint = status ? `bookings.php?status=${status}` : 'bookings.php';
        return await this.request(endpoint);
    },

    async cancelBooking(bookingId) {
        return await this.request(`bookings.php`, 'PUT', {
            action: 'cancel',
            booking_id: bookingId
        });
    },

    // Owner/admin decision on a pending Instapay screenshot ('approve' | 'reject')
    async reviewPayment(bookingId, decision) {
        return await this.request('bookings.php', 'PUT', {
            action: 'review_payment',
            booking_id: bookingId,
            decision
        });
    },

    async updateBookingStatus(bookingId, status) {
        const body = { action: 'update_status', booking_id: bookingId, status };
        if (status === 'confirmed') body.payment_status = 'paid';
        return await this.request('bookings.php', 'PUT', body);
    },

    async updateProfile(fullName, phone) {
        return await this.request('auth.php', 'POST', { action: 'update_profile', full_name: fullName, phone });
    },

    // Reviews endpoints
    async getReviews(fieldId) {
        return await this.request(`reviews.php?field_id=${fieldId}`);
    },

    async addReview(reviewData) {
        return await this.request('reviews.php', 'POST', { action: 'create', ...reviewData });
    },

    // Availability endpoints
    async getFieldAvailability(fieldId) {
        return await this.request(`availability.php?field_id=${fieldId}`);
    },

    async saveFieldAvailability(data) {
        return await this.request('availability.php', 'POST', data);
    },

    async getOwnerFields() {
        // Use dashboard data to get fields for now
        const res = await this.getDashboardStats();
        if (res && res.success && res.data && res.data.owner_fields) {
            return { success: true, data: res.data.owner_fields };
        }
        return { success: false, message: 'Could not fetch fields' };
    },

    // Dashboard endpoints
    async getDashboardStats() {
        return await this.request('dashboard.php');
    },

    // Field update/delete
    async updateField(fieldId, fieldData) {
        return await this.request('fields.php', 'POST', { action: 'edit', field_id: fieldId, ...fieldData });
    },

    async deleteField(fieldId) {
        return await this.request('fields.php', 'POST', { action: 'delete', field_id: fieldId });
    },

    // Helper to show login modal
    showLoginModal() {
        const loginModal = document.getElementById('loginModal');
        if (loginModal) {
            loginModal.classList.add('active');
            loginModal.setAttribute('aria-hidden', 'false');
        }
    }
};

// ===== DOM CACHE MODULE =====
const DOM = {
    cache: {},

    init: function () {
        // Pages
        this.cache.pages = {
            home: document.getElementById('homePage'),
            listing: document.getElementById('fieldListingPage'),
            details: document.getElementById('fieldDetailsPage'),
            dashboard: document.getElementById('ownerDashboardPage')
        };

        // Navigation
        this.cache.navbarToggle = document.getElementById('navbarToggle');
        this.cache.navbarMenu = document.getElementById('navbarMenu');

        // Buttons and actions
        this.cache.buttons = {
            login: document.getElementById('loginBtn'),
            register: document.getElementById('registerBtn'),
            listField: document.getElementById('listFieldBtn'),
            applyFilters: document.getElementById('applyFiltersBtn'),
            addReview: document.getElementById('addReviewBtn')
        };

        // Modals
        this.cache.modals = {
            login: document.getElementById('loginModal'),
            register: document.getElementById('registerModal'),
            review: document.getElementById('reviewModal'),
            loginClose: document.getElementById('loginModalClose'),
            registerClose: document.getElementById('registerModalClose'),
            reviewClose: document.getElementById('reviewModalClose')
        };

        // Forms
        this.cache.forms = {
            login: document.getElementById('loginForm'),
            register: document.getElementById('registerForm'),
            booking: document.getElementById('bookingForm'),
            review: document.getElementById('reviewForm')
        };

        // Review elements
        this.cache.review = {
            stars: document.querySelectorAll('.rating-star'),
            ratingInput: document.getElementById('reviewRating'),
            fieldIdInput: document.getElementById('reviewFieldId'),
            error: document.getElementById('reviewError')
        };

        // Content containers
        this.cache.containers = {
            featuredFields: document.getElementById('featuredFieldsContainer'),
            fieldList: document.getElementById('fieldListContainer'),
            pagination: document.getElementById('paginationContainer'),
            fieldGallery: document.getElementById('fieldGallery'),
            fieldAmenities: document.getElementById('fieldDetailAmenities'),
            fieldReviews: document.getElementById('fieldReviewsContainer'),
            timeSlots: document.getElementById('timeSlotsContainer'),
            dashboardContent: document.getElementById('dashboardTabContent')
        };

        // Filter elements
        this.cache.filters = {
            location: document.getElementById('locationFilter'),
            date: document.getElementById('dateFilter'),
            price: document.getElementById('priceFilter'),
            sortBy: document.getElementById('sortBy')
        };

        // Field detail elements
        this.cache.fieldDetails = {
            breadcrumb: document.getElementById('fieldDetailBreadcrumb'),
            title: document.getElementById('fieldDetailTitle'),
            price: document.getElementById('fieldDetailPrice'),
            location: document.getElementById('fieldDetailLocation'),
            rating: document.getElementById('fieldDetailRating'),
            capacity: document.getElementById('fieldDetailCapacity'),
            description: document.getElementById('fieldDetailDescription')
        };

        // Booking elements
        this.cache.booking = {
            date: document.getElementById('bookingDate'),
            hours: document.getElementById('bookingHours'),
            paymentMethod: document.getElementById('bookingPaymentMethod'),
            paymentUploadGroup: document.getElementById('instapayUploadGroup'),
            paymentScreenshot: document.getElementById('paymentScreenshot'),
            totalPrice: document.getElementById('totalPrice')
        };

        // Add listener for date change to reload time slots
        if (this.cache.booking.date) {
            this.cache.booking.date.addEventListener('change', () => {
                if (AppState.currentFieldId) {
                    PageManager.loadTimeSlots();
                }
            });
        }

        // Results counter
        this.cache.resultsCount = document.getElementById('resultsCount');

        return this;
    },

    // Helper method to get cached elements
    get: function (key) {
        return this.cache[key];
    },

    // Method to safely query elements
    query: function (selector) {
        return document.querySelector(selector);
    },

    // Method to create elements programmatically
    createElement: function (tag, attributes = {}, content = '') {
        const element = document.createElement(tag);

        // Set attributes
        Object.keys(attributes).forEach(attr => {
            element.setAttribute(attr, attributes[attr]);
        });

        // Set content
        if (typeof content === 'string') {
            element.innerHTML = content;
        } else if (content instanceof HTMLElement) {
            element.appendChild(content);
        } else if (Array.isArray(content)) {
            content.forEach(child => {
                if (child instanceof HTMLElement) {
                    element.appendChild(child);
                }
            });
        }

        return element;
    }
};

// ===== UTILITIES MODULE =====
const Utils = {
    /**
     * Format currency amount
     * @param {number} amount - The amount to format
     * @returns {string} Formatted currency string
     */
    formatCurrency: function (amount) {
        return `${amount} EGP/hr`;
    },

    /**
     * Generate star rating HTML
     * @param {number} rating - The rating (0-5)
     * @returns {string} HTML string of star icons
     */
    generateStarRating: function (rating) {
        const fullStars = Math.floor(rating);
        const hasHalfStar = rating % 1 >= 0.5;
        let starsHTML = '';

        // Add full stars
        for (let i = 0; i < fullStars; i++) {
            starsHTML += '<i class="fas fa-star" aria-hidden="true"></i>';
        }

        // Add half star if needed
        if (hasHalfStar) {
            starsHTML += '<i class="fas fa-star-half-alt" aria-hidden="true"></i>';
        }

        // Add empty stars
        const emptyStars = 5 - Math.ceil(rating);
        for (let i = 0; i < emptyStars; i++) {
            starsHTML += '<i class="far fa-star" aria-hidden="true"></i>';
        }

        return starsHTML;
    },

    /**
     * Generate pagination HTML
     * @param {number} currentPage - Current page number
     * @param {number} totalPages - Total number of pages
     * @param {number} visiblePages - Number of visible page links
     * @returns {string} Pagination HTML
     */
    generatePagination: function (currentPage, totalPages, visiblePages = 5) {
        if (totalPages <= 1) return '';

        let paginationHTML = '<ul class="pagination-list" role="navigation">';
        const halfVisible = Math.floor(visiblePages / 2);
        let startPage = Math.max(1, currentPage - halfVisible);
        let endPage = Math.min(totalPages, startPage + visiblePages - 1);

        // Adjust start page if we're near the end
        if (endPage - startPage + 1 < visiblePages) {
            startPage = Math.max(1, endPage - visiblePages + 1);
        }

        // Previous button
        if (currentPage > 1) {
            paginationHTML += `
                <li class="pagination-item">
                    <a href="#" class="pagination-link" data-page="${currentPage - 1}" aria-label="Previous page">
                        <i class="fas fa-chevron-left" aria-hidden="true"></i>
                    </a>
                </li>
            `;
        } else {
            paginationHTML += `
                <li class="pagination-item">
                    <span class="pagination-link disabled" aria-hidden="true">
                        <i class="fas fa-chevron-left"></i>
                    </span>
                </li>
            `;
        }

        // Page numbers
        for (let i = startPage; i <= endPage; i++) {
            if (i === currentPage) {
                paginationHTML += `
                    <li class="pagination-item">
                        <span class="pagination-link active" aria-current="page">${i}</span>
                    </li>
                `;
            } else {
                paginationHTML += `
                    <li class="pagination-item">
                        <a href="#" class="pagination-link" data-page="${i}">${i}</a>
                    </li>
                `;
            }
        }

        // Next button
        if (currentPage < totalPages) {
            paginationHTML += `
                <li class="pagination-item">
                    <a href="#" class="pagination-link" data-page="${currentPage + 1}" aria-label="Next page">
                        <i class="fas fa-chevron-right" aria-hidden="true"></i>
                    </a>
                </li>
            `;
        } else {
            paginationHTML += `
                <li class="pagination-item">
                    <span class="pagination-link disabled" aria-hidden="true">
                        <i class="fas fa-chevron-right"></i>
                    </span>
                </li>
            `;
        }

        paginationHTML += '</ul>';
        return paginationHTML;
    },

    /**
     * Debounce function to limit function calls
     */
    debounce: function (func, wait) {
        let timeout;
        return function executedFunction(...args) {
            const later = () => {
                clearTimeout(timeout);
                func(...args);
            };
            clearTimeout(timeout);
            timeout = setTimeout(later, wait);
        };
    },

    validateName: function (name) {
        return /^\p{L}[\p{L} .'-]{1,59}$/u.test(name.trim());
    },

    validatePhone: function (phone) {
        return /^01[0125]\d{8}$/.test(phone);
    },

    validatePassword: function (password) {
        return /^(?=.*[A-Za-z])(?=.*\d).{6,}$/.test(password);
    },

    /**
     * Validate email format
     */
    validateEmail: function (email) {
        if (!email || typeof email !== 'string') return false;
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        return emailRegex.test(email.trim());
    },

    /**
     * Format date for display
     */
    formatDate: function (dateString) {
        const options = { year: 'numeric', month: 'long', day: 'numeric' };
        return new Date(dateString).toLocaleDateString(undefined, options);
    },

    /**
     * Format time from 24-hour to 12-hour format
     * @param {string} time24 - Time in 24-hour format (HH:MM or HH:MM:SS)
     * @returns {string} Time in 12-hour format with AM/PM
     */
    formatTime: function (time24) {
        if (!time24) return '';

        // Extract hours and minutes from time string
        const parts = time24.split(':');
        let hours = parseInt(parts[0]);
        const minutes = parts[1] || '00';

        // Determine AM/PM
        const period = hours >= 12 ? 'PM' : 'AM';

        // Convert to 12-hour format
        hours = hours % 12 || 12; // Convert 0 to 12

        return `${hours}:${minutes} ${period}`;
    },

    /** Labels used for payment methods everywhere in the interface. */
    PAYMENT_LABELS: {
        cash: 'Cash',
        card: 'Card / Visa',
        visa: 'Card / Visa',
        fawry: 'Fawry',
        instapay: 'Instapay',
        bank_transfer: 'Bank Transfer',
        wallet: 'Wallet'
    },

    /**
     * Show only the payment methods the selected field accepts in the booking
     * form, and show the owner's Instapay details when Instapay is chosen.
     */
    applyFieldPaymentOptions: function (field) {
        const select = document.getElementById('bookingPaymentMethod');
        if (!select) return;
        let methods = field.payment_methods;
        try { if (typeof methods === 'string') methods = JSON.parse(methods); } catch (e) { methods = null; }
        if (!Array.isArray(methods) || methods.length === 0) methods = ['cash'];

        select.innerHTML = '';
        methods.forEach(m => {
            const opt = document.createElement('option');
            opt.value = m;
            opt.textContent = Utils.PAYMENT_LABELS[m] || m;
            select.appendChild(opt);
        });

        const info = document.getElementById('instapayInfo');
        if (info) {
            const account = field.instapay_account || '';
            const name = field.instapay_name || '';
            info.textContent = account
                ? `Send the total to Instapay: ${account}${name ? ' (' + name + ')' : ''}, then upload the screenshot below.`
                : 'Ask the field owner for the Instapay details, then upload the screenshot below.';
        }
        select.dispatchEvent(new Event('change'));
    },

    /**
     * Build the "Payment" cell for a booking row: payment method, a payment
     * status badge and - for Instapay - the review state of the screenshot.
     * @param {Object} booking - booking record returned by the bookings list
     * @returns {string} HTML for the table cell
     */
    renderPaymentCell: function (booking) {
        const method = (booking.payment_method || 'cash').replace('_', ' ');
        const paidClass = booking.payment_status === 'paid' ? 'status-confirmed' : 'status-pending';
        let html = `<span class="status-badge ${paidClass}">${booking.payment_status || 'pending'}</span><br>` +
            `<small class="text-muted">${method}</small>`;

        if (booking.payment_proof_status) {
            const proofClass = {
                pending: 'status-pending',
                approved: 'status-confirmed',
                rejected: 'status-cancelled'
            }[booking.payment_proof_status] || 'status-pending';
            html += `<br><span class="status-badge ${proofClass}">Proof ${booking.payment_proof_status}</span>`;
        }
        if (booking.payment_proof_path) {
            html += `<br><a class="proof-link" href="../${booking.payment_proof_path}" target="_blank" rel="noopener">View screenshot</a>`;
        }
        return html;
    },

    /**
     * Update map preview iframe
     * @param {string} location - Location string
     * @param {string} containerId - ID of container to render map in
     */
    updateMapPreview: function (location, containerId) {
        const container = document.getElementById(containerId);
        if (!container) return;

        if (!location || location.trim().length < 2) {
            container.innerHTML = '<div class="map-placeholder-text">Enter a location to see the map preview</div>';
            return;
        }

        const mapQuery = encodeURIComponent(location);
        container.innerHTML = `
            <iframe 
                width="100%" 
                height="200" 
                class="map-frame" 
                src="https://maps.google.com/maps?q=${mapQuery}&z=15&ie=UTF8&output=embed" 
                title="Field location map" 
                loading="lazy"
                allowfullscreen="allowfullscreen">
            </iframe>
        `;
    }
};

// ===== PAGE MANAGER MODULE =====
const PageManager = {
    /**
     * Show a specific page and hide others
     * @param {string} pageId - ID of the page to show
     */
    showPage: function (pageId) {
        // Validate page ID
        const validPages = ['homePage', 'fieldListingPage', 'fieldDetailsPage', 'ownerDashboardPage'];
        if (!validPages.includes(pageId)) {
            console.error('Invalid page ID:', pageId);
            return;
        }

        if (pageId === 'ownerDashboardPage' &&
            (!AppState.user || !['owner', 'admin'].includes(AppState.user.role))) {
            window.history.replaceState(null, '', '#homePage');
            if (!AppState.user) {
                API.showLoginModal();
            }
            pageId = 'homePage';
        }

        // Hide all pages
        document.querySelectorAll('.page').forEach(page => {
            page.classList.remove('active');
            page.setAttribute('aria-hidden', 'true');
        });

        // Show the requested page
        const targetPage = document.getElementById(pageId);
        if (targetPage) {
            targetPage.classList.add('active');
            targetPage.setAttribute('aria-hidden', 'false');

            // Update current page state
            AppState.setCurrentPage(pageId);

            // Update navigation active state
            this.updateNavigationState(pageId);

            // Update document title
            this.updateDocumentTitle(pageId);

            // Initialize page-specific content
            this.initializePageContent(pageId);

            // Scroll to top
            window.scrollTo({ top: 0, behavior: 'smooth' });

            // Update URL hash (only if needed, but since we rely on hashchange, this is mostly verification)
            // if (window.location.hash.substring(1) !== pageId) {
            //    window.history.pushState(null, '', `#${pageId}`);
            // }
        }
    },

    /**
     * Update navigation active state
     * @param {string} pageId - Current page ID
     */
    updateNavigationState: function (pageId) {
        document.querySelectorAll('.nav-link').forEach(link => {
            link.classList.remove('active');
            link.setAttribute('aria-current', 'false');
        });

        const activeLink = document.querySelector(`.nav-link[data-page="${pageId}"]`);
        if (activeLink) {
            activeLink.classList.add('active');
            activeLink.setAttribute('aria-current', 'page');
        }
    },

    /**
     * Update document title based on current page
     * @param {string} pageId - Current page ID
     */
    updateDocumentTitle: function (pageId) {
        const titles = {
            homePage: 'PlayZone - Football Field Booking',
            fieldListingPage: 'Find Fields - PlayZone',
            fieldDetailsPage: 'Field Details - PlayZone',
            ownerDashboardPage: 'Dashboard - PlayZone'
        };

        document.title = titles[pageId] || 'PlayZone - Football Field Booking';
    },

    /**
     * Initialize page-specific content
     * @param {string} pageId - Page ID to initialize
     */
    initializePageContent: function (pageId) {
        switch (pageId) {
            case 'homePage':
                this.loadFeaturedFields();
                break;
            case 'fieldListingPage':
                this.loadFieldList();
                break;
            case 'ownerDashboardPage':
                this.loadDashboardContent();
                break;
            case 'fieldDetailsPage':
                // Content loaded when navigating to details
                break;
        }
    },

    /**
     * Load featured fields on home page
     */
    loadFeaturedFields: async function () {
        const container = DOM.get('containers').featuredFields;
        if (!container) return;

        const result = await API.getFields({ featured: true, limit: 3 });

        if (result && result.success) {
            const featuredFields = result.data;

            if (featuredFields.length === 0) {
                container.innerHTML = `
                    <div class="no-featured" role="status">
                        <p>No featured fields available at the moment.</p>
                    </div>
                `;
                return;
            }

            let html = '';
            const timestamp = new Date().getTime(); // Cache-busting for fresh images
            featuredFields.forEach(field => {
                const hasImage = field.images && field.images.length > 0;
                // Add timestamp to force browser to fetch the most recent image
                const imageUrl = hasImage ? `${field.images[0]}?t=${timestamp}` : null;
                html += `
                    <div class="field-card" data-id="${field.id}" data-owner="${field.owner_id}" role="article" aria-label="${field.name}">
                        ${hasImage ? `<img src="${imageUrl}" alt="${field.name}" class="field-image" loading="lazy" onerror="this.parentElement.innerHTML='<div class=\'field-no-image\'>Image unavailable</div>';" />` : `<div class="field-no-image">No image</div>`}
                        <div class="field-content">
                            <h3 class="field-title">${field.name}</h3>
                                <p class="field-location">${field.location}</p>
                                <div class="field-amenities-preview">
                                    ${field.amenities && field.amenities.length > 0 ?
                        field.amenities.slice(0, 3).map(a => `<span class="amenity-tag" title="${a.name}"><i class="fas ${a.icon}"></i> ${a.name}</span>`).join('') +
                        (field.amenities.length > 3 ? `<span class="amenity-tag" title="More amenities">+${field.amenities.length - 3}</span>` : '')
                        : ''}
                                </div>
                                <div class="field-meta">
                                    <span class="field-price">${Utils.formatCurrency(field.price_per_hour)}</span>
                                    <div class="field-rating">
                                        ${Utils.generateStarRating(field.average_rating || 0)}
                                        <span class="sr-only">Rating: ${field.average_rating || 0} out of 5 stars</span>
                                        <span aria-hidden="true">${field.average_rating || 'New'}</span>
                                        <span class="review-count">(${field.review_count || 0})</span>
                                    </div>
                                </div>
                        </div>
                    </div>
                `;
            });

            container.innerHTML = html;
        } else {
            container.innerHTML = `
                <div class="error" role="alert">
                    <p>Failed to load featured fields. ${result?.message || 'Please try again later.'}</p>
                </div>
            `;
        }
    },

    /**
     * Load field list with filtering and sorting
     * @param {number} page - Page number for pagination
     */
    loadFieldList: async function (page = 1) {
        const container = DOM.get('containers').fieldList;
        const paginationContainer = DOM.get('containers').pagination;
        if (!container) return;

        // Get filter values
        const locationFilter = DOM.get('filters').location.value.trim();
        const dateFilter = DOM.get('filters').date.value;
        const priceFilter = DOM.get('filters').price.value;
        const sortBy = DOM.get('filters').sortBy.value;

        // Build filters object for API
        const filters = {
            page: page,
            limit: 6
        };

        if (locationFilter) filters.location = locationFilter;
        if (dateFilter) filters.date = dateFilter;
        if (priceFilter) {
            if (priceFilter === '0-50') {
                filters.min_price = 0;
                filters.max_price = 50;
            } else if (priceFilter === '50-100') {
                filters.min_price = 50;
                filters.max_price = 100;
            } else if (priceFilter === '100-200') {
                filters.min_price = 100;
                filters.max_price = 200;
            } else if (priceFilter === '200+') {
                filters.min_price = 200;
            }
        }
        if (sortBy) filters.sort_by = sortBy;

        const result = await API.getFields(filters);

        if (result && result.success) {
            const fields = result.data;
            const pagination = result.pagination;

            // Update results count
            if (DOM.get('resultsCount')) {
                DOM.get('resultsCount').textContent = pagination.total_items || fields.length;
            }

            // Display fields
            if (fields.length === 0) {
                container.innerHTML = `
                    <div class="no-results" role="status">
                        <h3>No fields match your filters</h3>
                        <p>Try adjusting your search criteria or browse our featured fields.</p>
                        <a href="#homePage" class="btn btn-primary" data-page="homePage">View Featured Fields</a>
                    </div>
                `;
            } else {
                let fieldsHTML = '';
                const timestamp = new Date().getTime(); // Cache-busting for fresh images
                fields.forEach(field => {
                    const hasImage = field.images && field.images.length > 0;
                    // Add timestamp to ensure most recent images are loaded
                    const imageUrl = hasImage ? `${field.images[0]}?t=${timestamp}` : null;
                    fieldsHTML += `
                        <div class="field-card" data-id="${field.id}" data-owner="${field.owner_id}" role="article" aria-label="${field.name}">
                            ${hasImage ? `<img src="${imageUrl}" alt="${field.name}" class="field-image" loading="lazy" onerror="this.parentElement.innerHTML='<div class=\'field-no-image\'>Image unavailable</div>';" />` : `<div class="field-no-image">No image</div>`}
                            <div class="field-content">
                                <h3 class="field-title">${field.name}</h3>
                                <p class="field-location">${field.location}</p>
                                <p class="field-description">${field.description ? field.description.substring(0, 100) + '...' : ''}</p>
                                <div class="field-amenities-preview">
                                    ${field.amenities && field.amenities.length > 0 ?
                            field.amenities.slice(0, 3).map(a => `<span class="amenity-tag" title="${a.name}"><i class="fas ${a.icon}"></i> ${a.name}</span>`).join('') +
                            (field.amenities.length > 3 ? `<span class="amenity-tag" title="More amenities">+${field.amenities.length - 3}</span>` : '')
                            : ''}
                                </div>
                                <div class="field-meta">
                                    <span class="field-price">${Utils.formatCurrency(field.price_per_hour)}</span>
                                    <div class="field-rating">
                                        ${Utils.generateStarRating(field.average_rating || 0)}
                                        <span class="sr-only">Rating: ${field.average_rating || 0} out of 5 stars</span>
                                        <span aria-hidden="true">${field.average_rating || 'New'}</span>
                                        <span class="review-count">(${field.review_count || 0})</span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    `;
                });

                container.innerHTML = fieldsHTML;
                // Attach owner controls (edit/delete) via delegation
                fields.forEach(field => {
                    const card = container.querySelector(`.field-card[data-id="${field.id}"]`);
                    if (!card) return;
                    const user = AppState.user;

                    // Explicitly hide for players, only show for admin or owner of the specific field
                    const isOwner = user && user.role !== 'player' &&
                        (user.role === 'admin' || (user.role === 'owner' && Number(user.id) === Number(field.owner_id)));

                    if (isOwner) {
                        const controls = document.createElement('div');
                        controls.className = 'field-controls';
                        controls.innerHTML = `
                            <button class="btn btn-outline btn-sm edit-field" data-id="${field.id}">Edit</button>
                            <button class="btn btn-danger btn-sm delete-field" data-id="${field.id}">Delete</button>
                        `;
                        card.appendChild(controls);
                    }
                });
            }

            // Update pagination
            if (paginationContainer && pagination.total_pages > 1) {
                paginationContainer.innerHTML = Utils.generatePagination(page, pagination.total_pages);
                paginationContainer.style.display = 'flex';
            } else if (paginationContainer) {
                paginationContainer.innerHTML = '';
                paginationContainer.style.display = 'none';
            }
        } else {
            container.innerHTML = `
                <div class="error" role="alert">
                    <p>Failed to load fields. ${result?.message || 'Please try again later.'}</p>
                </div>
            `;
        }
    },

    /**
     * Show field details page
     * @param {number} fieldId - ID of the field to show
     */
    showFieldDetails: async function (fieldId) {
        console.log('PageManager.showFieldDetails called for ID:', fieldId);
        const result = await API.getFieldDetails(fieldId);
        console.log('getFieldDetails result:', result);

        if (result && result.success) {
            const field = result.data;

            // Update application state
            AppState.setCurrentField(fieldId);
            AppState.currentField = field; // Store full field object

            // Update field details in DOM
            this.updateFieldDetails(field);

            // Load time slots
            this.loadTimeSlots();

            // Update total price
            this.updateTotalPrice();

            // Show field details page
            this.showPage('fieldDetailsPage');
        } else {
            console.error('Field not found:', fieldId);
            this.showPage('fieldListingPage');
        }
    },

    /**
     * Update field details in the DOM
     * @param {Object} field - Field object with details
     */
    updateFieldDetails: function (field) {
        const details = DOM.get('fieldDetails');

        // Update all field detail elements
        if (details.breadcrumb) details.breadcrumb.textContent = field.name;
        if (details.title) details.title.textContent = field.name;
        if (details.price) details.price.textContent = Utils.formatCurrency(field.price_per_hour);
        if (details.location) details.location.textContent = field.location;
        if (details.rating) {
            details.rating.innerHTML = `
                ${Utils.generateStarRating(field.average_rating || 0)}
                <span class="sr-only">Rating: ${field.average_rating || 0} out of 5 stars</span>
                <span aria-hidden="true">${field.average_rating || 'New'}</span>
                <span class="review-count">(${field.review_count || 0} reviews)</span>
            `;
        }

        // Update Amenities
        const amenitiesContainer = DOM.get('containers').fieldAmenities;
        if (amenitiesContainer) {
            if (field.amenities && field.amenities.length > 0) {
                amenitiesContainer.innerHTML = `
                    <h4 class="mb-3">Amenities</h4>
                    <div class="field-amenities-list">
                        ${field.amenities.map(a => `
                            <div class="amenity-item">
                                <i class="fas ${a.icon || 'fa-check'} amenity-icon" aria-hidden="true"></i>
                                <span class="amenity-name">${a.name}</span>
                            </div>
                        `).join('')}
                    </div>
                `;
            } else {
                amenitiesContainer.innerHTML = '';
            }
        }

        // Update Reviews
        const reviewsContainer = DOM.get('containers').fieldReviews;
        const addReviewBtn = DOM.get('buttons').addReview;

        if (reviewsContainer) {
            reviewsContainer.innerHTML = '<div class="loading-spinner">Loading reviews...</div>';
            // Fetch reviews asynchronously
            API.getReviews(field.id).then(response => {
                if (response.success && response.data.length > 0) {
                    reviewsContainer.innerHTML = response.data.map(review => `
                        <div class="review-card">
                            <div class="review-header">
                                <div class="review-author-info">
                                    <span class="review-author">${review.reviewer_name || 'Anonymous Player'}</span>
                                    <span class="review-rating-badge">
                                        ${review.rating} <i class="fas fa-star"></i>
                                    </span>
                                </div>
                                <span class="review-date">${new Date(review.created_at).toLocaleDateString()}</span>
                            </div>
                            <div class="review-stars-display">
                                ${Utils.generateStarRating(review.rating)}
                            </div>
                            <p class="review-comment">${review.comment}</p>
                        </div>
                    `).join('');
                } else {
                    reviewsContainer.innerHTML = '<p class="text-muted">No reviews yet.</p>';
                }
            }).catch(err => {
                console.error('Failed to load reviews', err);
                reviewsContainer.innerHTML = '<p class="error-text">Could not load reviews.</p>';
            });
        }

        // Show/Hide Add Review Button
        if (addReviewBtn) {
            if (!AppState.user) {
                // Not logged in - show button to prompt login
                addReviewBtn.style.display = 'inline-flex';
                // Remove potential duplicate listeners by cloning or just relying on single init
                // Ideally we handle the click logic to check auth
            } else if (AppState.user.role === 'player') {
                // Logged in as player
                addReviewBtn.style.display = 'inline-flex';
            } else {
                // Owner or Admin
                addReviewBtn.style.display = 'none';
            }
        }
        if (details.capacity) {
            const sport = field.sport_type === 'padel' ? 'Padel' : 'Football';
            details.capacity.textContent = field.capacity ? `${field.capacity} (${sport})` : sport;
        }
        Utils.applyFieldPaymentOptions(field);
        if (details.description) details.description.textContent = field.description;

        // Update Payment Methods
        const paymentContainer = document.getElementById('fieldPaymentMethods');
        if (paymentContainer) {
            let methods = [];
            if (field.payment_methods) {
                try {
                    methods = typeof field.payment_methods === 'string' ?
                        JSON.parse(field.payment_methods) : field.payment_methods;
                } catch (e) {
                    console.error('Error parsing payment methods', e);
                    methods = ['cash'];
                }
            } else {
                methods = ['cash'];
            }

            if (methods.length > 0) {
                const methodLabels = Utils.PAYMENT_LABELS;

                paymentContainer.innerHTML = `
                    <h4 class="mb-2 mt-4">Accepted Payment Methods</h4>
                    <div class="payment-methods-list">
                        ${methods.map(m => `
                            <span class="payment-method-badge">
                                <i class="fas ${m === 'cash' ? 'fa-money-bill-wave' : (m === 'card' || m === 'visa') ? 'fa-credit-card' : m === 'wallet' ? 'fa-wallet' : m === 'instapay' ? 'fa-mobile-alt' : m === 'fawry' ? 'fa-receipt' : 'fa-university'}"></i>
                                ${methodLabels[m] || m}
                            </span>
                        `).join(' ')}
                    </div>
                `;
                paymentContainer.style.display = 'block';
            } else {
                paymentContainer.style.display = 'none';
            }
        }

        // --- GOOGLE MAPS INTEGRATION ---
        const mapContainer = document.querySelector('.map-placeholder');
        if (mapContainer && field.location) {
            const mapQuery = encodeURIComponent(field.location);
            // Use Google Maps Embed API (iframe)
            // Use z=16 for more "direct" view, and remove 't=' if not needed
            mapContainer.innerHTML = `
                <iframe 
                    width="100%" 
                    height="100%" 
                    class="map-frame map-frame-tall" 
                    src="https://maps.google.com/maps?q=${mapQuery}&z=16&ie=UTF8&output=embed" 
                    title="Field location map" 
                    loading="lazy"
                    allowfullscreen="allowfullscreen">
                </iframe>
            `;
        }

        // Update gallery with Cache Busting
        const gallery = DOM.get('containers').fieldGallery;
        if (gallery) {
            let galleryHTML = '';
            if (field.images && field.images.length > 0) {
                const timestamp = new Date().getTime(); // Force refresh images
                console.log('Loading field images:', field.images); // Debug
                field.images.forEach((image, index) => {
                    const imageUrl = `${image}?t=${timestamp}`;
                    galleryHTML += `
                        <img src="${imageUrl}" alt="${field.name} - Image ${index + 1}" 
                             class="${index === 0 ? 'active' : ''}" 
                             loading="${index === 0 ? 'eager' : 'lazy'}"
                             onerror="console.error('Failed to load image:', this.src); this.style.display='none';" />
                    `;
                });
            } else {
                console.warn('No images available for field ID:', field.id); // Debug
                galleryHTML = `<div class="field-no-image">No images available</div>`;
            }
            gallery.innerHTML = galleryHTML;
        }
    },

    /**
     * Load available time slots for booking
     */
    /**
     * Load available time slots for booking
     */
    loadTimeSlots: async function () {
        const container = DOM.get('containers').timeSlots;
        if (!container) return;

        container.innerHTML = '<div class="loading-spinner">Loading slots...</div>';

        // Default to today if no date selected
        let date = DOM.get('booking').date.value;
        if (!date) {
            const today = new Date().toISOString().split('T')[0];
            DOM.get('booking').date.value = today;
            date = today;
        }

        // Fetch real availability from backend
        let bookedSlots = [];
        try {
            const response = await API.request(`bookings.php?action=get_availability&field_id=${AppState.currentFieldId}&date=${date}`);
            if (response && response.success) {
                bookedSlots = response.booked_slots || [];
            }
        } catch (error) {
            console.error('Failed to fetch availability:', error);
        }

        // Fetch field availability settings
        let startHour = 8;
        let endHour = 23;
        let isOpen = true;

        try {
            const availRes = await API.getFieldAvailability(AppState.currentFieldId);
            if (availRes && availRes.success && availRes.availability) {
                const dayIndex = new Date(date).getDay();
                const daySched = availRes.availability.find(a => parseInt(a.day_of_week) === dayIndex);

                if (daySched) {
                    isOpen = parseInt(daySched.is_available) === 1;
                    if (isOpen) {
                        startHour = parseInt(daySched.start_time.split(':')[0]);
                        endHour = parseInt(daySched.end_time.split(':')[0]);
                    }
                }
            }
        } catch (err) {
            console.error('Failed to fetch field schedule', err);
        }

        if (!isOpen) {
            container.innerHTML = '<p class="text-danger text-center p-3">Field is closed on this date.</p>';
            return;
        }

        const timeSlots = [];
        const slotInterval = 1;
        // startHour and endHour are already set above

        for (let hour = startHour; hour < endHour; hour++) {
            const timeString = `${hour.toString().padStart(2, '0')}:00`;

            const isBooked = bookedSlots.some(slot => {
                const bookingStart = parseInt(slot.start_time.split(':')[0]);
                const bookingEnd = parseInt(slot.end_time.split(':')[0]);
                return hour >= bookingStart && hour < bookingEnd;
            });

            timeSlots.push({
                time: timeString,
                available: !isBooked
            });
        }

        // Add extra slots later in the day so the UI exposes more available booking windows.
        const maxHour = 23;
        if (endHour <= maxHour) {
            for (let hour = endHour; hour <= maxHour; hour++) {
                const timeString = `${hour.toString().padStart(2, '0')}:00`;
                if (hour >= startHour) {
                    timeSlots.push({
                        time: timeString,
                        available: true
                    });
                }
            }
        }

        let timeSlotsHTML = '';

        timeSlots.forEach(slot => {
            const slotClass = slot.available ? 'time-slot' : 'time-slot booked';
            const formattedTime = Utils.formatTime(slot.time);
            const ariaLabel = slot.available ? `Book at ${formattedTime}` : `${formattedTime} - Booked`;

            timeSlotsHTML += `
                <button type="button" class="${slotClass}" 
                        data-time="${slot.time}"
                        ${!slot.available ? 'disabled' : ''}
                        aria-label="${ariaLabel}">
                    ${formattedTime}
                </button>
            `;
        });

        container.innerHTML = timeSlotsHTML;
    },

    /**
     * Update total price based on selected duration
     */
    updateTotalPrice: function () {
        const totalPriceElement = DOM.get('booking').totalPrice;
        if (!totalPriceElement || !AppState.currentField) return;

        const hours = parseInt(DOM.get('booking').hours.value) || 1;
        const pricePerHour = parseFloat(AppState.currentField.price_per_hour);
        const total = pricePerHour * hours;

        // Show total price even before slot selection for better UX
        // But maybe use a different placeholder or indicator if needed
        totalPriceElement.value = `$${total.toFixed(2)}`;

        // Add a class if selected to highlight it
        if (document.querySelector('.time-slot.selected')) {
            totalPriceElement.classList.add('ready');
        } else {
            totalPriceElement.classList.remove('ready');
        }
    },

    /**
     * Load dashboard content based on selected tab
     */
    loadDashboardContent: async function () {
        const container = DOM.get('containers').dashboardContent;
        if (!container) return;

        if (!AppState.user) {
            container.innerHTML = `
                <div class="dashboard-error" role="alert">
                    <h2>Please Login</h2>
                    <p>You need to login to access the dashboard.</p>
                    <button class="btn btn-primary" id="dashboardLoginBtn">Login</button>
                </div>
            `;
            return;
        }

        let dashboardHTML = '';

        switch (AppState.currentDashboardTab) {
            case 'dashboard':
                dashboardHTML = await this.generateDashboardOverview();
                break;
            case 'myFields':
                dashboardHTML = await this.generateMyFieldsContent();
                break;
            case 'bookings':
                dashboardHTML = await this.generateBookingsContent();
                break;
            case 'addField':
                dashboardHTML = this.generateAddFieldForm();
                break;
            case 'profile':
                dashboardHTML = this.generateProfileContent();
                break;
            case 'schedule':
                dashboardHTML = await this.generateScheduleManager();
                break;
            default:
                dashboardHTML = `
                    <div class="dashboard-error" role="alert">
                        <h2>Content Not Available</h2>
                        <p>The requested dashboard section is not available.</p>
                    </div>
                `;
        }

        container.innerHTML = dashboardHTML;
    },

    /**
     * Generate dashboard overview HTML
     * @returns {string} Dashboard overview HTML
     */
    generateDashboardOverview: async function () {
        const result = await API.getDashboardStats();

        if (result && result.success) {
            const data = result.data;

            return `
                <div class="dashboard-overview" role="region" aria-label="Dashboard overview">
                    <h2>Dashboard Overview</h2>
                    <div class="stats-grid">
                        <div class="stat-card" role="status">
                            <div class="stat-value">${data.stats.total_fields || 0}</div>
                            <div class="stat-label">Total Fields</div>
                        </div>
                        <div class="stat-card" role="status">
                            <div class="stat-value">${data.stats.confirmed_bookings || 0}</div>
                            <div class="stat-label">Active Bookings</div>
                        </div>
                        <div class="stat-card" role="status">
                            <div class="stat-value">${data.stats.pending_bookings || 0}</div>
                            <div class="stat-label">Pending Requests</div>
                        </div>
                        <div class="stat-card" role="status">
                            <div class="stat-value">$${data.stats.total_revenue || 0}</div>
                            <div class="stat-label">Total Revenue</div>
                        </div>
                    </div>
                </div>
            `;
        } else {
            return `
                <div class="dashboard-error" role="alert">
                    <h2>Failed to Load Dashboard</h2>
                    <p>${result?.message || 'Please try again later.'}</p>
                </div>
            `;
        }
    },

    /**
     * Generate my fields content HTML
     * @returns {string} My fields content HTML
     */
    generateMyFieldsContent: async function () {
        const result = await API.getDashboardStats();
        if (!result || !result.success) {
            return `
                <div class="dashboard-error" role="alert">
                    <h2>Failed to load your fields</h2>
                    <p>${result?.message || 'Please try again later.'}</p>
                </div>
            `;
        }

        const ownerFields = result.data.owner_fields || [];
        console.log('My Fields Debug:', ownerFields); // DEBUG LOG

        if (ownerFields.length === 0) {
            return `
                <div class="dashboard-header">
                    <h2>My Fields</h2>
                    <button class="btn btn-primary" id="addFieldBtn" type="button">Add New Field</button>
                </div>
                <div class="no-fields" role="status">
                    <p>You haven't added any fields yet.</p>
                    <button class="btn btn-primary" id="addFirstFieldBtn">Add Your First Field</button>
                </div>
            `;
        }

        let fieldsHtml = `
            <div class="dashboard-header">
                <h2>My Fields</h2>
                <button class="btn btn-primary" id="addFieldBtn" type="button">Add New Field</button>
            </div>
            <div class="my-fields-grid">
        `;

        ownerFields.forEach(field => {
            // Fix for image property access
            let imageUrl = null;
            if (field.images && field.images.length > 0) {
                imageUrl = field.images[0];
            }
            console.log('Field Image Debug:', field.name, imageUrl); // DEBUG LOG

            // Robust image HTML with error handling
            const imageHtml = imageUrl ?
                `<img src="${imageUrl}" alt="${field.name}" class="field-image" onerror="this.onerror=null;this.parentElement.innerHTML='<div class=\\'field-no-image small\\'>Image Error</div>';" />` :
                `<div class="field-no-image small">No image</div>`;

            fieldsHtml += `
                <div class="my-field-card" data-id="${field.id}">
                    <div class="my-field-media">${imageHtml}</div>
                    <div class="my-field-info">
                        <h3>${field.name}</h3>
                        <p>${field.location || ''}</p>
                        <div class="my-field-actions">
                            <button class="btn btn-outline btn-sm edit-field" data-id="${field.id}">Edit</button>
                            <button class="btn btn-danger btn-sm delete-field" data-id="${field.id}">Delete</button>
                        </div>
                    </div>
                </div>
            `;
        });

        fieldsHtml += `</div>`;
        return fieldsHtml;
    },

    /**
     * Generate bookings content HTML
     * @returns {string} Bookings content HTML
     */
    generateBookingsContent: async function () {
        console.log('Fetching bookings for dashboard...');
        const result = await API.getBookings();
        console.log('Bookings API result:', result);

        if (!result || !result.success) {
            return `
                <div class="dashboard-error" role="alert">
                    <h2>Failed to load bookings</h2>
                    <p>${result?.message || 'Please try again later.'}</p>
                </div>
            `;
        }

        const bookings = result.data || [];
        const isOwner = AppState.user && AppState.user.role === 'owner';

        if (bookings.length === 0) {
            return `
                <div class="dashboard-header">
                    <h2>Bookings</h2>
                </div>
                <div class="no-bookings" role="status">
                    <p>No bookings found.</p>
                </div>
            `;
        }

        let bookingsHtml = `
            <div class="dashboard-header">
                <h2>Bookings</h2>
            </div>
            <div class="table-responsive">
                <table class="bookings-table">
                    <thead>
                        <tr>
                            <th>Field</th>
                            ${isOwner ? '<th>Player</th>' : '<th>Owner</th>'}
                            <th>Date</th>
                            <th>Time</th>
                            <th>Duration</th>
                            <th>Total Price</th>
                            <th>Status</th>
                            <th>Payment</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
        `;

        bookings.forEach(booking => {
            const canCancel = (booking.status === 'pending' || booking.status === 'confirmed');
            const canReviewPayment = isOwner && booking.payment_proof_status === 'pending';
            const playerOrOwner = isOwner ?
                (booking.player_name || booking.player_email || 'N/A') :
                (booking.owner_name || 'N/A');

            bookingsHtml += `
                <tr>
                    <td>${booking.field_name}</td>
                    <td>${playerOrOwner}</td>
                    <td>${Utils.formatDate(booking.booking_date)}</td>
                    <td>${Utils.formatTime(booking.start_time)} - ${Utils.formatTime(booking.end_time)}</td>
                    <td>${booking.duration_hours} hrs</td>
                    <td>$${booking.total_price}</td>
                    <td><span class="status-badge status-${booking.status}">${booking.status}</span></td>
                    <td>${Utils.renderPaymentCell(booking)}</td>
                    <td>
                        <div class="booking-actions">
                        ${isOwner ? `
                        ${isOwner && !canReviewPayment && booking.status === 'pending' && booking.payment_method !== 'instapay' ?
                        `<button class="btn btn-sm btn-primary btn-set-status" data-booking-id="${booking.id}" data-status="confirmed">Confirm &amp; mark paid</button>` : ''}
                        ${isOwner && booking.status === 'confirmed' ?
                        `<button class="btn btn-sm btn-primary btn-set-status" data-booking-id="${booking.id}" data-status="completed">Complete</button>` : ''}
                        ${canReviewPayment ?
                        `<button class="btn btn-sm btn-primary btn-review-payment" data-booking-id="${booking.id}" data-decision="approve">Approve</button>
                         <button class="btn btn-sm btn-danger btn-review-payment" data-booking-id="${booking.id}" data-decision="reject">Reject</button>` : ''}
                        ${canCancel ?
                        `<button class="btn btn-sm btn-danger btn-cancel-booking" data-booking-id="${booking.id}">Cancel</button>` :
                        (canReviewPayment ? '' : '<span class="text-muted">-</span>')}
                        ` : `
                        ${canCancel ?
                        `<button class="btn btn-sm btn-danger btn-cancel-booking" data-booking-id="${booking.id}">Cancel</button>` :
                        '<span class="text-muted">-</span>'}
                        `}
                        </div>
                    </td>
                </tr>
            `;
        });

        bookingsHtml += `
                    </tbody>
                </table>
            </div>
        `;

        return bookingsHtml;
    },

    /**
     * Generate add field form HTML
     * @returns {string} Add field form HTML
     */
    generateAddFieldForm: function () {
        return `
            <h2>Add New Field</h2>
            <form id="addFieldForm" class="dashboard-form" role="form">
                <div class="form-row">
                    <div class="form-group">
                        <label for="fieldName" class="form-label">Field Name</label>
                        <input type="text" class="form-input" id="fieldName" required />
                    </div>
                    <div class="form-group">
                        <label for="fieldLocation" class="form-label">Location</label>
                        <input type="text" class="form-input" id="fieldLocation" required />
                        <div class="map-preview" id="addFieldMapPreview">
                            <div class="map-placeholder-text">Enter a location to see the map preview</div>
                        </div>
                    </div>
                </div>
                <div class="form-row">
                    <div class="form-group">
                        <label for="fieldPrice" class="form-label">Price per Hour (EGP)</label>
                        <input type="number" class="form-input" id="fieldPrice" min="0" step="0.01" required />
                    </div>
                    <div class="form-group">
                        <label for="fieldSport" class="form-label">Sport</label>
                        <select class="form-select" id="fieldSport" required>
                            <option value="football">Football</option>
                            <option value="padel">Padel</option>
                        </select>
                    </div>
                    <div class="form-group">
                        <label for="fieldCapacity" class="form-label">Capacity</label>
                        <select class="form-select" id="fieldCapacity" required>
                            <option value="">Select capacity</option>
                            <option value="2v2">2v2 (padel)</option>
                            <option value="5v5">5v5</option>
                            <option value="7v7">7v7</option>
                            <option value="11v11">11v11</option>
                        </select>
                    </div>
                </div>
                <div class="form-group">
                    <label class="form-label">Accepted Payment Methods</label>
                    <div class="checkbox-group">
                        <label class="checkbox-label">
                            <input type="checkbox" name="field_payment_method" value="cash" checked> Cash
                        </label>
                        <label class="checkbox-label">
                            <input type="checkbox" name="field_payment_method" value="card"> Card / Visa
                        </label>
                        <label class="checkbox-label">
                            <input type="checkbox" name="field_payment_method" value="fawry"> Fawry
                        </label>
                        <label class="checkbox-label">
                            <input type="checkbox" name="field_payment_method" value="instapay"> Instapay
                        </label>
                        <label class="checkbox-label">
                            <input type="checkbox" name="field_payment_method" value="bank_transfer"> Bank Transfer
                        </label>
                        <label class="checkbox-label">
                            <input type="checkbox" name="field_payment_method" value="wallet"> Wallet
                        </label>
                    </div>
                </div>
                <div class="form-row">
                    <div class="form-group">
                        <label for="fieldMaxHours" class="form-label">Longest booking (hours)</label>
                        <input type="number" class="form-input" id="fieldMaxHours" min="1" max="24" value="8" required />
                    </div>
                    <div class="form-group">
                        <label for="fieldInstapayAccount" class="form-label">Instapay address / phone (shown to players)</label>
                        <input type="text" class="form-input" id="fieldInstapayAccount" maxlength="100" placeholder="e.g. name@instapay" />
                    </div>
                    <div class="form-group">
                        <label for="fieldInstapayName" class="form-label">Instapay account name</label>
                        <input type="text" class="form-input" id="fieldInstapayName" maxlength="150" />
                    </div>
                </div>
                <div class="form-group">
                    <label for="fieldDescription" class="form-label">Description</label>
                    <textarea class="form-input" id="fieldDescription" rows="4" required></textarea>
                </div>
                <div class="form-group">
                    <label for="fieldPhotos" class="form-label">Field Photos</label>
                    <div class="photo-upload-area" id="photoUploadArea">
                        <input type="file" class="form-input" id="fieldPhotos" accept="image/*" multiple />
                        <div class="photo-preview-container" id="photoPreviewContainer"></div>
                    </div>
                    <small class="form-help">Upload one or more photos of your field (JPG, PNG, etc.)</small>
                </div>
                <button type="submit" class="btn btn-primary">Add Field</button>
            </form>
        `;
    },

    /**
     * Generate profile content HTML
     * @returns {string} Profile content HTML
     */
    generateProfileContent: function () {
        return `
            <h2>Profile Settings</h2>
            <form id="profileForm" class="dashboard-form" role="form">
                <div class="form-section">
                    <h3>Personal Information</h3>
                    <div class="form-row">
                        <div class="form-group">
                            <label for="profileName" class="form-label">Full Name</label>
                            <input type="text" class="form-input" id="profileName" value="${AppState.user?.full_name || ''}" required />
                        </div>
                        <div class="form-group">
                            <label for="profileEmail" class="form-label">Email Address</label>
                            <input type="email" class="form-input" id="profileEmail" value="${AppState.user?.email || ''}" readonly />
                        </div>
                    </div>
                </div>
                <div class="form-group">
                    <label for="profilePhone" class="form-label">Mobile number</label>
                    <input type="tel" class="form-input" id="profilePhone" value="${AppState.user?.phone || ''}" />
                </div>
                <button type="submit" class="btn btn-primary">Update Profile</button>
            </form>
        `;
    },

    async generateScheduleManager() {
        if (!AppState.user || AppState.user.role !== 'owner') return '';

        // We need fields first to select which one to schedule
        // Loading fields...
        const fieldsRes = await API.getOwnerFields();
        const fields = (fieldsRes && fieldsRes.success) ? fieldsRes.data : [];

        if (fields.length === 0) {
            return `
                <div class="schedule-manager">
                    <h2>Manage Schedule</h2>
                    <p class="text-muted">You need to add a field before you can set a schedule.</p>
                    <button type="button" class="btn btn-primary btn-go-add-field">Add Your First Field</button>
                </div>
            `;
        }

        const selectedFieldId = AppState.currentScheduleFieldId || fields[0].id; // Default to first

        // Fetch existing availability
        const availRes = await API.getFieldAvailability(selectedFieldId);
        const availability = (availRes && availRes.success) ? availRes.availability : [];

        // Helper to get day schedule
        const getDaySchedule = (dayIndex) => {
            return availability.find(a => parseInt(a.day_of_week) === dayIndex) || {
                start_time: '08:00:00',
                end_time: '23:00:00',
                is_available: 1
            };
        };

        const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

        let headerHtml = `
            <h2>Manage Schedule</h2>
            <div class="form-group schedule-select">
                <label for="scheduleFieldSelect">Select Field:</label>
                <select id="scheduleFieldSelect" class="form-select">
                    ${fields.map(f => `<option value="${f.id}" ${parseInt(f.id) === parseInt(selectedFieldId) ? 'selected' : ''}>${f.name}</option>`).join('')}
                </select>
            </div>
            <form id="scheduleForm" class="dashboard-form">
                <input type="hidden" id="scheduleFieldId" value="${selectedFieldId}">
                <div class="schedule-grid">
        `;

        let rowsHtml = days.map((day, index) => {
            const sched = getDaySchedule(index);
            const isOpen = parseInt(sched.is_available) === 1;

            return `
                <div class="schedule-row form-section schedule-day">
                    <div class="d-flex align-items-center justify-content-between">
                        <h4 class="schedule-day-name">${day}</h4>
                        <div class="schedule-controls d-flex align-items-center gap-3">
                            <label class="switch">
                                <input type="checkbox" class="day-toggle" data-day="${index}" ${isOpen ? 'checked' : ''}>
                                <span class="slider round"></span>
                                <span class="label-text schedule-state">${isOpen ? 'Open' : 'Closed'}</span>
                            </label>
                            <div class="time-inputs d-flex align-items-center gap-2 ${isOpen ? '' : 'is-closed'}" id="time-inputs-${index}">
                                <input type="time" class="form-input" name="start_${index}" value="${sched.start_time.substring(0, 5)}" required>
                                <span>to</span>
                                <input type="time" class="form-input" name="end_${index}" value="${sched.end_time.substring(0, 5)}" required>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        }).join('');

        const footerHtml = `
                </div>
                <div class="form-actions mt-4">
                    <button type="submit" class="btn btn-primary">Save Schedule</button>
                    <span id="scheduleStatus" class="ms-3"></span>
                </div>
            </form>
        `;

        return headerHtml + rowsHtml + footerHtml;
    }
};

// ===== EVENT HANDLERS MODULE =====
const EventHandlers = {
    /**
     * Initialize all event listeners
     */
    init: async function () {
        // Initialize DOM cache
        DOM.init();

        // Set up all event listeners
        this.setupNavigationEvents();
        this.setupModalEvents();
        this.setupReviewEvents();
        this.setupFormEvents();
        this.setupFieldInteractions();
        this.setupDashboardEvents();
        this.setupPhotoPreview();
        this.handleFieldControls();
        this.setupUtilityEvents();

        // Initialize featured fields
        PageManager.loadFeaturedFields();

        // Set today's date as minimum for date inputs
        this.setMinDateForInputs();

        // Update navbar when user state changes
        AppState.addEventListener('userChanged', (data) => {
            this.updateAuthUI(data.user);
        });

        // Resolve the session before routing so protected pages never flash for logged-out users.
        await this.checkUserSession();
        this.setupHistoryManagement();
        this.handleInitialPageLoad();

        console.log('PlayZone application initialized successfully');
    },

    /**
     * Update authentication UI in navbar when user logs in/out
     * @param {Object|null} user - user object or null
     */
    updateAuthUI: function (user) {
        console.log('=== updateAuthUI called ===', { user }); // Debug

        // Get static navbar elements
        const userGreeting = document.getElementById('userGreeting');
        const dashboardBtn = document.getElementById('dashboardBtnStatic');
        const logoutBtn = document.getElementById('logoutBtnStatic');
        const loginBtn = document.getElementById('loginBtn');
        const registerBtn = document.getElementById('registerBtn');

        // Manage Owner Dashboard Link
        const ownerDashboardLink = document.getElementById('navOwnerDashboard');
        const ownerDashboardItem = document.getElementById('navOwnerDashboardItem');
        const footerDashboardItem = document.getElementById('footerOwnerDashboardItem');
        const isOwnerOrAdmin = user && (user.role === 'owner' || user.role === 'admin');

        if (ownerDashboardLink) {
            ownerDashboardLink.style.display = isOwnerOrAdmin ? 'flex' : 'none';
            ownerDashboardLink.classList.toggle('is-hidden', !isOwnerOrAdmin);
        }
        if (ownerDashboardItem) {
            ownerDashboardItem.style.display = isOwnerOrAdmin ? 'flex' : 'none';
            ownerDashboardItem.classList.toggle('is-hidden', !isOwnerOrAdmin);
        }
        if (footerDashboardItem) {
            footerDashboardItem.style.display = isOwnerOrAdmin ? '' : 'none';
            footerDashboardItem.classList.toggle('is-hidden', !isOwnerOrAdmin);
        }

        // Manage Dashboard Sidebar Items
        const myFieldsItem = document.getElementById('navItemMyFields');
        const addFieldItem = document.getElementById('navItemAddField');
        if (myFieldsItem) myFieldsItem.style.display = isOwnerOrAdmin ? '' : 'none';
        if (addFieldItem) addFieldItem.style.display = isOwnerOrAdmin ? '' : 'none';

        if (user) {
            console.log('User logged in, showing logout button'); // Debug
            // User is logged in - show user menu, hide login/register
            if (userGreeting) {
                userGreeting.textContent = `Hi, ${user.full_name || user.email}`;
                userGreeting.style.display = 'inline-block';
            }
            if (dashboardBtn) dashboardBtn.style.display = isOwnerOrAdmin ? 'inline-block' : 'none';
            if (logoutBtn) logoutBtn.style.display = 'inline-block';
            if (loginBtn) loginBtn.style.display = 'none';
            if (registerBtn) registerBtn.style.display = 'none';

            // Attach logout handler (remove old listener first)
            if (logoutBtn) {
                const newLogoutBtn = logoutBtn.cloneNode(true);
                logoutBtn.parentNode.replaceChild(newLogoutBtn, logoutBtn);
                newLogoutBtn.addEventListener('click', async () => {
                    console.log('Logout clicked'); // Debug
                    await API.logout();
                    AppState.setUser(null);
                    if (AppState.currentPage === 'ownerDashboardPage') {
                        window.location.hash = 'homePage';
                    }
                });
            }

            // Dashboard button handler
            if (dashboardBtn && isOwnerOrAdmin) {
                const newDashboardBtn = dashboardBtn.cloneNode(true);
                dashboardBtn.parentNode.replaceChild(newDashboardBtn, dashboardBtn);
                newDashboardBtn.addEventListener('click', () => {
                    window.location.hash = 'ownerDashboardPage';
                });
            }
        } else {
            console.log('User not logged in, hiding logout button'); // Debug
            // User is logged out - show login/register, hide user menu
            if (userGreeting) userGreeting.style.display = 'none';
            if (dashboardBtn) dashboardBtn.style.display = 'none';
            if (logoutBtn) logoutBtn.style.display = 'none';
            if (loginBtn) loginBtn.style.display = 'inline-block';
            if (registerBtn) registerBtn.style.display = 'inline-block';
        }
    },

    /**
     * Handle browser back/forward buttons
     */
    setupHistoryManagement: function () {
        window.addEventListener('hashchange', () => {
            const hash = window.location.hash.substring(1);
            console.log('Hash changed to:', hash);
            const validPages = ['homePage', 'fieldListingPage', 'ownerDashboardPage'];

            // Support field details with id: fieldDetailsPage?id=123
            if (hash.startsWith('fieldDetailsPage')) {
                const parts = hash.split('?');
                const params = new URLSearchParams(parts[1] || '');
                const id = params.get('id');
                console.log('Hash identifies fieldDetailsPage with ID:', id);
                if (id) {
                    PageManager.showFieldDetails(id);
                } else {
                    PageManager.showPage('fieldDetailsPage');
                }
                return;
            }

            if (validPages.includes(hash)) {
                PageManager.showPage(hash);
            } else {
                PageManager.showPage('homePage');
            }
        });
    },

    /**
     * Handle initial page load based on URL hash
     */
    handleInitialPageLoad: function () {
        const hash = window.location.hash.substring(1);
        console.log('Initial page load, hash:', hash); // Debug

        const validPages = ['homePage', 'fieldListingPage', 'ownerDashboardPage'];

        // Handle field details page with ID
        if (hash.startsWith('fieldDetailsPage')) {
            const parts = hash.split('?');
            const params = new URLSearchParams(parts[1] || '');
            const id = params.get('id');
            console.log('Field details page, ID:', id); // Debug
            if (id) {
                PageManager.showFieldDetails(id);
                return;
            }
        }

        // Handle regular pages
        if (validPages.includes(hash)) {
            PageManager.showPage(hash);
        } else if (hash) {
            console.warn('Invalid hash:', hash, '- redirecting to home');
            PageManager.showPage('homePage');
            window.history.replaceState(null, '', '#homePage');
        } else {
            // No hash, show home page
            PageManager.showPage('homePage');
            window.history.replaceState(null, '', '#homePage');
        }
    },

    /**
     * Check user session on startup
     */
    async checkUserSession() {
        const result = await API.checkSession();
        if (result && result.success && result.user) {
            AppState.setUser(result.user);
        }
    },

    /**
     * Set up navigation event listeners
     */
    setupNavigationEvents: function () {
        // Mobile menu toggle
        if (DOM.get('navbarToggle')) {
            DOM.get('navbarToggle').addEventListener('click', () => {
                const menu = DOM.get('navbarMenu');
                menu.classList.toggle('active');

                const isExpanded = menu.classList.contains('active');
                DOM.get('navbarToggle').setAttribute('aria-expanded', isExpanded);
            });
        }

        // Page navigation using event delegation
        // Page navigation using event delegation
        document.addEventListener('click', (e) => {
            const pageLink = e.target.closest('[data-page]');
            if (pageLink) {
                e.preventDefault();
                const pageId = pageLink.dataset.page;
                // Just update hash, let hashchange handle history and page showing
                window.location.hash = pageId;

                // Close mobile menu if open
                const menu = DOM.get('navbarMenu');
                if (menu.classList.contains('active')) {
                    menu.classList.remove('active');
                    DOM.get('navbarToggle').setAttribute('aria-expanded', 'false');
                }
            }
        });
    },

    /**
     * Set up modal event listeners
     */
    setupModalEvents: function () {
        const modals = DOM.get('modals');

        // Open modal buttons
        if (DOM.get('buttons').login) {
            DOM.get('buttons').login.addEventListener('click', () => {
                modals.login.classList.add('active');
                modals.login.setAttribute('aria-hidden', 'false');
            });
        }

        if (DOM.get('buttons').register) {
            DOM.get('buttons').register.addEventListener('click', () => {
                modals.register.classList.add('active');
                modals.register.setAttribute('aria-hidden', 'false');
            });
        }

        if (DOM.get('buttons').listField) {
            DOM.get('buttons').listField.addEventListener('click', () => {
                modals.register.classList.add('active');
                modals.register.setAttribute('aria-hidden', 'false');
            });
        }

        // Close modal buttons (x)
        Object.keys(modals).forEach(key => {
            if (key.includes('Close') && modals[key]) {
                modals[key].addEventListener('click', () => {
                    // Find parent modal
                    const modal = modals[key].closest('.modal');
                    if (modal) {
                        modal.classList.remove('active');
                        modal.setAttribute('aria-hidden', 'true');
                    }
                });
            }
        });

        // Close on click outside
        window.addEventListener('click', (e) => {
            if (e.target.classList.contains('modal')) {
                e.target.classList.remove('active');
                e.target.setAttribute('aria-hidden', 'true');
            }
        });

        // Close modals with Escape key
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                const activeModal = document.querySelector('.modal.active');
                if (activeModal) {
                    activeModal.classList.remove('active');
                    activeModal.setAttribute('aria-hidden', 'true');
                }
            }
        });
    },

    /**
     * Set up Review Modal events
     */
    setupReviewEvents: function () {
        const addReviewBtn = DOM.get('buttons').addReview;
        const reviewModal = DOM.get('modals').review;
        const errorDiv = DOM.get('review').error;

        if (addReviewBtn && reviewModal) {
            addReviewBtn.addEventListener('click', (e) => {
                e.preventDefault();

                if (!AppState.user) {
                    DOM.get('modals').login.classList.add('active');
                    DOM.get('modals').login.setAttribute('aria-hidden', 'false');
                    // Optionally show a message
                    return;
                }

                if (AppState.currentField) {
                    DOM.get('review').fieldIdInput.value = AppState.currentField.id;
                }
                reviewModal.classList.add('active');
                reviewModal.setAttribute('aria-hidden', 'false');
                if (errorDiv) errorDiv.style.display = 'none';
            });
        }

        // Star Rating Interaction
        const stars = DOM.get('review').stars;
        const ratingInput = DOM.get('review').ratingInput;

        if (stars && stars.length > 0) {
            stars.forEach(star => {
                star.addEventListener('click', function () {
                    const value = this.dataset.value;
                    if (ratingInput) ratingInput.value = value;
                    // Update visual state
                    stars.forEach(s => {
                        if (parseFloat(s.dataset.value) <= parseFloat(value)) {
                            s.classList.add('active');
                            s.classList.remove('far'); // remove empty
                            s.classList.add('fas');    // add filled
                        } else {
                            s.classList.remove('active');
                            s.classList.remove('fas');    // remove filled
                            s.classList.add('far');       // add empty
                        }
                    });
                });
            });
        }

        // Review Form Submission
        const form = DOM.get('forms').review;
        if (form) {
            form.addEventListener('submit', async (e) => {
                e.preventDefault();
                if (errorDiv) errorDiv.style.display = 'none';

                const rating = ratingInput ? ratingInput.value : 0;
                const commentInput = document.getElementById('reviewComment');
                const comment = commentInput ? commentInput.value.trim() : '';
                const fieldId = document.getElementById('reviewFieldId').value;

                if (!rating) {
                    if (errorDiv) {
                        errorDiv.textContent = 'Please select a rating.';
                        errorDiv.style.display = 'block';
                    }
                    return;
                }

                const submitBtn = form.querySelector('button[type="submit"]');
                const originalText = submitBtn ? submitBtn.textContent : 'Submit';
                if (submitBtn) {
                    submitBtn.disabled = true;
                    submitBtn.textContent = 'Submitting...';
                }

                try {
                    const result = await API.addReview({
                        field_id: fieldId,
                        rating: rating,
                        comment: comment
                    });

                    if (result.success) {
                        reviewModal.classList.remove('active');
                        form.reset();
                        if (stars) {
                            stars.forEach(s => {
                                s.classList.remove('active');
                                s.classList.remove('fas');
                                s.classList.add('far');
                            });
                        }
                        if (ratingInput) ratingInput.value = '';

                        const updatedFieldRes = await API.getFieldDetails(fieldId);
                        if (updatedFieldRes.success) {
                            AppState.currentField = updatedFieldRes.data;
                            PageManager.updateFieldDetails(updatedFieldRes.data);
                            alert('Review submitted successfully!');
                        }
                    } else {
                        if (errorDiv) {
                            errorDiv.textContent = result.message || 'Failed to submit review.';
                            errorDiv.style.display = 'block';
                        }
                    }
                } catch (err) {
                    console.error('Review submit error', err);
                    if (errorDiv) {
                        errorDiv.textContent = 'An error occurred. Please try again.';
                        errorDiv.style.display = 'block';
                    }
                } finally {
                    if (submitBtn) {
                        submitBtn.disabled = false;
                        submitBtn.textContent = originalText;
                    }
                }
            });
        }
    },

    /**
     * Set up form event listeners
     */
    setupFormEvents: function () {
        const forms = DOM.get('forms');

        // Login form
        if (forms.login) {
            forms.login.addEventListener('submit', async (e) => {
                e.preventDefault();
                await this.handleLoginFormSubmit(e.target);
            });
        }

        // Register form
        if (forms.register) {
            forms.register.addEventListener('submit', async (e) => {
                e.preventDefault();
                await this.handleRegisterFormSubmit(e.target);
            });

            // Handle role change to show/hide verification fields
            const roleSelect = document.getElementById('registerRole');
            const verificationFields = document.getElementById('ownerVerificationFields');
            if (roleSelect && verificationFields) {
                roleSelect.addEventListener('change', (e) => {
                    if (e.target.value === 'owner') {
                        verificationFields.style.display = 'block';
                    } else {
                        verificationFields.style.display = 'none';
                    }
                });
            }
        }

        // Booking form
        if (forms.booking) {
            forms.booking.addEventListener('submit', async (e) => {
                e.preventDefault();
                await this.handleBookingFormSubmit(e.target);
            });
        }

        // Filter form elements
        const filters = DOM.get('filters');

        // Apply filters button
        if (DOM.get('buttons').applyFilters) {
            DOM.get('buttons').applyFilters.addEventListener('click', () => {
                PageManager.loadFieldList();
            });
        }

        // Real-time filtering with debounce
        if (filters.location) {
            const debouncedFilter = Utils.debounce(() => {
                PageManager.loadFieldList();
            }, 300);

            filters.location.addEventListener('input', debouncedFilter);
        }

        // Sort field list
        if (filters.sortBy) {
            filters.sortBy.addEventListener('change', () => {
                PageManager.loadFieldList();
            });
        }
    },

    /**
     * Handle clicks on edit/delete controls (delegated)
     */
    handleFieldControls: function () {
        document.addEventListener('click', async (e) => {
            const editBtn = e.target.closest('.edit-field');
            const deleteBtn = e.target.closest('.delete-field');

            if (editBtn) {
                const fieldId = editBtn.getAttribute('data-id');
                // Open modal instead of prompt
                this.openEditFieldModal(fieldId);
            }

            if (deleteBtn) {
                const fieldId = deleteBtn.getAttribute('data-id');
                if (!confirm('Are you sure you want to delete this field? This cannot be undone.')) return;
                const res = await API.deleteField(fieldId);
                if (res && res.success) {
                    alert('Field deleted');
                    // Reload current view
                    if (AppState.currentDashboardTab === 'myFields') {
                        PageManager.loadDashboardContent();
                    } else {
                        PageManager.loadFieldList();
                    }
                } else {
                    alert('Failed to delete field: ' + (res?.message || ''));
                }
            }
        });

        // Edit form submit handler
        const editForm = document.getElementById('editFieldForm');
        if (editForm) {
            editForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                await this.handleEditFormSubmit(e.target);
            });
        }

        // Close Edit modal
        const closeBtn = document.getElementById('editFieldModalClose');
        const modal = document.getElementById('editFieldModal');
        if (closeBtn && modal) {
            closeBtn.addEventListener('click', () => {
                modal.classList.remove('active');
            });
            modal.addEventListener('click', (e) => {
                if (e.target === modal) modal.classList.remove('active');
            });
        }

        // Handle Image Removal in Edit Modal
        document.addEventListener('click', async (e) => {
            const removeBtn = e.target.closest('.btn-remove-img');
            if (removeBtn) {
                const imgUrl = removeBtn.getAttribute('data-img-url');
                const fieldId = document.getElementById('editFieldId').value;

                if (confirm('Are you sure you want to remove this image?')) {
                    const res = await API.request('fields.php', 'POST', {
                        action: 'delete_image',
                        field_id: fieldId,
                        image_url: imgUrl
                    });

                    if (res && res.success) {
                        removeBtn.closest('.edit-image-preview').remove();
                        // Also refresh the My Fields list behind the modal if needed
                        PageManager.loadDashboardContent();
                    } else {
                        alert('Failed to remove image: ' + (res?.message || 'Unknown error'));
                    }
                }
            }
        });
    },

    openEditFieldModal: async function (fieldId) {
        const modal = document.getElementById('editFieldModal');
        if (!modal) return;

        // Fetch current details
        const res = await API.getFieldDetails(fieldId);
        if (!res || !res.success) {
            alert('Failed to load field details');
            return;
        }
        const field = res.data;

        // Populate form
        document.getElementById('editFieldId').value = field.id;
        document.getElementById('editFieldName').value = field.name;
        document.getElementById('editFieldLocation').value = field.location;
        document.getElementById('editFieldPrice').value = field.price_per_hour;
        document.getElementById('editFieldCapacity').value = field.capacity || '';
        document.getElementById('editFieldDescription').value = field.description || '';
        document.getElementById('editFieldSport').value = field.sport_type || 'football';
        document.getElementById('editFieldMaxHours').value = field.max_booking_hours || 8;
        document.getElementById('editFieldInstapayAccount').value = field.instapay_account || '';
        document.getElementById('editFieldInstapayName').value = field.instapay_name || '';

        // Populate payment methods
        const paymentCheckboxes = document.querySelectorAll('input[name="edit_payment_method"]');
        if (paymentCheckboxes.length > 0) {
            let fieldMethods = [];
            if (field.payment_methods) {
                try {
                    fieldMethods = typeof field.payment_methods === 'string' ?
                        JSON.parse(field.payment_methods) : field.payment_methods;
                } catch (e) {
                    console.error('Error parsing payment methods', e);
                    fieldMethods = ['cash'];
                }
            } else {
                fieldMethods = ['cash'];
            }

            paymentCheckboxes.forEach(cb => {
                cb.checked = fieldMethods.includes(cb.value);
            });
        }

        // Show existing images
        const existingImagesContainer = document.getElementById('editExistingImages');
        if (existingImagesContainer) {
            existingImagesContainer.innerHTML = '';
            if (field.images && field.images.length > 0) {
                field.images.forEach((imgUrl, index) => {
                    const imgDiv = document.createElement('div');
                    imgDiv.className = 'edit-image-preview';
                    imgDiv.innerHTML = `
                        <img src="${imgUrl}" alt="Field image ${index + 1}" />
                        <button type="button" class="btn-remove-img" data-img-url="${imgUrl}">Remove</button>
                    `;
                    existingImagesContainer.appendChild(imgDiv);
                });
            } else {
                existingImagesContainer.innerHTML = '<p class="text-muted">No images yet</p>';
            }
        }

        modal.classList.add('active');

        // Initial map preview
        Utils.updateMapPreview(field.location, 'editFieldMapPreview');

        // Add real-time preview listener
        const locationInput = document.getElementById('editFieldLocation');
        if (locationInput) {
            const debouncedMapUpdate = Utils.debounce((val) => {
                Utils.updateMapPreview(val, 'editFieldMapPreview');
            }, 500);

            locationInput.oninput = (e) => debouncedMapUpdate(e.target.value);
        }
    },

    handleEditFormSubmit: async function (form) {
        const fieldId = form.querySelector('#editFieldId').value;
        const submitBtn = form.querySelector('button[type="submit"]');
        const originalText = submitBtn.textContent;

        this.showFormLoading(form, 'Updating field...');

        try {
            // 1. Upload new photos if any
            const photoInput = form.querySelector('#editFieldPhotos');
            const newImageUrls = [];

            if (photoInput && photoInput.files.length > 0) {
                // Determine upload URL
                const uploadUrl = API.baseURL ? (API.baseURL.replace(/\/$/, '') + '/upload.php') : '../backend/api/upload.php';
                console.log('Using upload URL:', uploadUrl); // Debug

                const uploadPromises = Array.from(photoInput.files).map(file => {
                    const formData = new FormData();
                    formData.append('photo', file);
                    formData.append('field_id', fieldId); // Optional association

                    return fetch(uploadUrl, {
                        method: 'POST',
                        body: formData,
                        credentials: 'include'
                    }).then(res => res.json());
                });

                const results = await Promise.all(uploadPromises);
                results.forEach(res => {
                    if (res && res.success && res.url) {
                        newImageUrls.push(res.url);
                    }
                });
            }

            // 2. Prepare update data
            const paymentMethods = Array.from(form.querySelectorAll('input[name="edit_payment_method"]:checked')).map(cb => cb.value);

            const data = {
                action: 'edit', // Ensure action is set for backend
                field_id: fieldId,
                name: form.querySelector('#editFieldName').value,
                location: form.querySelector('#editFieldLocation').value,
                price_per_hour: form.querySelector('#editFieldPrice').value,
                capacity: form.querySelector('#editFieldCapacity').value,
                description: form.querySelector('#editFieldDescription').value,
                sport_type: form.querySelector('#editFieldSport').value,
                max_booking_hours: parseInt(form.querySelector('#editFieldMaxHours').value, 10) || 8,
                instapay_account: form.querySelector('#editFieldInstapayAccount').value,
                instapay_name: form.querySelector('#editFieldInstapayName').value,
                payment_methods: paymentMethods,
                new_images: newImageUrls
            };

            // 3. Send update
            // Use API.updateField if available, or direct fetch
            console.log('Sending update:', data);

            let res;
            if (typeof API.updateField === 'function') {
                res = await API.updateField(fieldId, data);
            } else {
                // Fallback direct request
                const response = await fetch(`${API.baseUrl}/api/fields.php`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(data)
                });
                res = await response.json();
            }

            this.hideFormLoading(form);

            if (res && res.success) {
                this.showFormSuccess(form, 'Field updated successfully!');

                setTimeout(() => {
                    document.getElementById('editFieldModal').classList.remove('active');
                    form.reset();
                    document.getElementById('editFieldPhotos').value = ''; // Clear file input

                    // Refresh view
                    if (AppState.currentDashboardTab === 'myFields') {
                        PageManager.loadDashboardContent();
                    } else {
                        PageManager.loadFieldList();
                    }
                }, 1500);
            } else {
                this.showFormError(form, res?.message || 'Failed to update field');
            }
        } catch (error) {
            console.error('Update error:', error);
            this.hideFormLoading(form);
            this.showFormError(form, 'An error occurred during update');
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = originalText;
        }
    },

    /**
     * Set up field interaction event listeners
     */
    setupFieldInteractions: function () {
        // Field card clicks with proper navigation
        document.addEventListener('click', (e) => {
            const fieldCard = e.target.closest('.field-card');
            if (fieldCard && fieldCard.dataset.id) {
                console.log('Field card clicked, ID:', fieldCard.dataset.id);
                // Prevent click if it's on edit/delete buttons
                if (e.target.closest('.edit-field, .delete-field, .field-controls')) {
                    console.log('Click on controls, ignoring card navigation');
                    return; // Let edit/delete handlers manage these
                }

                const targetHash = `#fieldDetailsPage?id=${fieldCard.dataset.id}`;
                console.log('Target hash:', targetHash, 'Current hash:', window.location.hash);

                // If the hash is already the target, hashchange won't fire.
                // Call showFieldDetails directly in this case.
                if (window.location.hash === targetHash) {
                    console.log('Hash already matches, forcing refresh for field:', fieldCard.dataset.id);
                    PageManager.showFieldDetails(fieldCard.dataset.id);
                } else {
                    // Update URL hash for browser history support
                    console.log('Updating hash to:', targetHash);
                    window.location.hash = targetHash;
                }
            }
        });

        // Time slot selection
        document.addEventListener('click', (e) => {
            if (e.target.classList.contains('time-slot') &&
                !e.target.classList.contains('booked') &&
                !e.target.disabled) {
                // Remove selection from all time slots
                document.querySelectorAll('.time-slot').forEach(slot => {
                    slot.classList.remove('selected');
                    slot.setAttribute('aria-pressed', 'false');
                });

                // Add selection to clicked time slot
                e.target.classList.add('selected');
                e.target.setAttribute('aria-pressed', 'true');

                // Update total price
                PageManager.updateTotalPrice();
            }
        });
    },

    /**
     * Set up dashboard event listeners
     */
    setupDashboardEvents: function () {
        // Dashboard navigation using event delegation
        document.addEventListener('click', async (e) => {
            const navLink = e.target.closest('.nav-link[data-tab]');
            if (navLink) {
                e.preventDefault();

                // Update active tab
                document.querySelectorAll('.dashboard-nav .nav-link').forEach(link => {
                    link.classList.remove('active');
                    link.setAttribute('aria-selected', 'false');
                });

                navLink.classList.add('active');
                navLink.setAttribute('aria-selected', 'true');

                // Update current tab state
                AppState.currentDashboardTab = navLink.dataset.tab;

                // Load dashboard content
                await PageManager.loadDashboardContent();

                // setup map preview for add field if that's the current tab
                if (AppState.currentDashboardTab === 'addField') {
                    const locationInput = document.getElementById('fieldLocation');
                    if (locationInput) {
                        const debouncedMapUpdate = Utils.debounce((val) => {
                            Utils.updateMapPreview(val, 'addFieldMapPreview');
                        }, 500);
                        locationInput.oninput = (e) => debouncedMapUpdate(e.target.value);
                    }
                }
            }
        });

        // Add field button in My Fields tab
        document.addEventListener('click', async (e) => {
            if (e.target.id === 'addFieldBtn' || e.target.id === 'addFirstFieldBtn') {
                // Update active tab
                document.querySelectorAll('.dashboard-nav .nav-link').forEach(link => {
                    link.classList.remove('active');
                    link.setAttribute('aria-selected', 'false');
                });

                const addFieldTab = document.querySelector('.nav-link[data-tab="addField"]');
                if (addFieldTab) {
                    addFieldTab.classList.add('active');
                    addFieldTab.setAttribute('aria-selected', 'true');

                    // Update current tab state
                    AppState.currentDashboardTab = 'addField';

                    // Load dashboard content
                    await PageManager.loadDashboardContent();
                }
            }
        });

        // Dashboard form submissions
        document.addEventListener('submit', async (e) => {
            if (e.target.id === 'addFieldForm') {
                e.preventDefault();
                this.handleAddFieldFormSubmit(e.target);
            }

            if (e.target.id === 'profileForm') {
                e.preventDefault();
                this.handleProfileFormSubmit(e.target);
            }

            if (e.target.id === 'scheduleForm') {
                e.preventDefault();
                const form = e.target;
                const fieldId = document.getElementById('scheduleFieldId').value;
                const statusSpan = document.getElementById('scheduleStatus');

                if (statusSpan) statusSpan.textContent = 'Saving...';

                // Collect schedule data
                const schedules = [];
                for (let i = 0; i < 7; i++) {
                    const toggle = form.querySelector(`.day-toggle[data-day="${i}"]`);
                    if (toggle) {
                        const isOpen = toggle.checked;
                        if (isOpen) {
                            const start = form.querySelector(`input[name="start_${i}"]`).value;
                            const end = form.querySelector(`input[name="end_${i}"]`).value;
                            schedules.push({
                                day_of_week: i,
                                start_time: start,
                                end_time: end,
                                is_available: 1
                            });
                        }
                    }
                }

                try {
                    const res = await API.saveFieldAvailability({
                        field_id: fieldId,
                        schedules: schedules
                    });

                    if (res && res.success) {
                        if (statusSpan) {
                            statusSpan.textContent = 'Saved successfully!';
                            statusSpan.className = 'ms-3 text-success';
                            setTimeout(() => { statusSpan.textContent = ''; }, 3000);
                        }
                    } else {
                        if (statusSpan) {
                            statusSpan.textContent = 'Error: ' + (res?.message || 'Failed to save');
                            statusSpan.className = 'ms-3 text-danger';
                        }
                    }
                } catch (err) {
                    console.error('Save schedule error', err);
                    if (statusSpan) {
                        statusSpan.textContent = 'Error saving schedule';
                        statusSpan.className = 'ms-3 text-danger';
                    }
                }
            }
        });

        // Schedule Field Selection Change
        document.addEventListener('change', async (e) => {
            if (e.target.id === 'scheduleFieldSelect') {
                AppState.currentScheduleFieldId = e.target.value;
                // Reload section to refresh data
                const content = await PageManager.generateScheduleManager();
                const container = DOM.get('containers').dashboardContent;
                if (container) container.innerHTML = content;
            }

            // Schedule Day Toggle
            if (e.target.classList.contains('day-toggle')) {
                const dayIndex = e.target.dataset.day;
                const timeInputs = document.getElementById(`time-inputs-${dayIndex}`);
                const labelText = e.target.parentElement.querySelector('.label-text');

                if (e.target.checked) {
                    timeInputs.style.display = 'flex';
                    labelText.textContent = 'Open';
                } else {
                    timeInputs.style.display = 'none';
                    labelText.textContent = 'Closed';
                }
            }
        });

        document.addEventListener('click', (e) => {
            if (e.target.closest('.btn-go-add-field')) document.querySelector('[data-tab=addField]').click();
        });

        // Owner: confirm (and mark paid) or complete a booking
        document.addEventListener('click', async (e) => {
            const btn = e.target.closest('.btn-set-status');
            if (!btn) return;
            const status = btn.getAttribute('data-status');
            if (!confirm(status === 'confirmed' ? 'Confirm this booking and mark it as paid?' : 'Mark this booking as completed?')) return;
            try {
                const result = await API.updateBookingStatus(btn.getAttribute('data-booking-id'), status);
                alert(result && result.message ? result.message : 'Update failed');
                if (result && result.success) await PageManager.loadDashboardContent();
            } catch (error) {
                console.error('Booking status error:', error);
                alert('An error occurred while updating the booking');
            }
        });

        // Owner: approve / reject a pending Instapay screenshot
        document.addEventListener('click', async (e) => {
            const btn = e.target.closest('.btn-review-payment');
            if (!btn) return;

            const decision = btn.getAttribute('data-decision');
            const verb = decision === 'approve' ? 'approve' : 'reject';
            if (!confirm(`Are you sure you want to ${verb} this payment?`)) {
                return;
            }

            try {
                const result = await API.reviewPayment(btn.getAttribute('data-booking-id'), decision);
                alert(result && result.message ? result.message : 'Payment review failed');
                if (result && result.success) {
                    await PageManager.loadDashboardContent();
                }
            } catch (error) {
                console.error('Payment review error:', error);
                alert('An error occurred while reviewing the payment');
            }
        });

        // Cancel booking button click
        document.addEventListener('click', async (e) => {
            const cancelBtn = e.target.closest('.btn-cancel-booking');
            if (cancelBtn) {
                const bookingId = cancelBtn.getAttribute('data-booking-id');

                if (!confirm('Are you sure you want to cancel this booking? The time slot will become available again.')) {
                    return;
                }

                try {
                    const result = await API.cancelBooking(bookingId);

                    if (result && result.success) {
                        alert('Booking cancelled successfully');
                        // Reload bookings content
                        await PageManager.loadDashboardContent();
                    } else {
                        alert('Failed to cancel booking: ' + (result?.message || 'Unknown error'));
                    }
                } catch (error) {
                    console.error('Cancel booking error:', error);
                    alert('An error occurred while cancelling the booking');
                }
            }
        });
    },

    /**
     * Set up photo preview functionality
     */
    setupPhotoPreview: function () {
        document.addEventListener('change', (e) => {
            if (e.target.id === 'fieldPhotos') {
                const files = e.target.files;
                const previewContainer = document.getElementById('photoPreviewContainer');

                if (!previewContainer) return;

                previewContainer.innerHTML = '';

                for (let file of files) {
                    if (file.type.startsWith('image/')) {
                        const reader = new FileReader();

                        reader.onload = (event) => {
                            const previewDiv = document.createElement('div');
                            previewDiv.className = 'photo-preview';
                            previewDiv.innerHTML = `
                                <img src="${event.target.result}" alt="Photo preview" />
                                <button type="button" class="remove-photo" data-filename="${file.name}">
                                    <i class="fas fa-times"></i>
                                </button>
                            `;
                            previewContainer.appendChild(previewDiv);
                        };

                        reader.readAsDataURL(file);
                    }
                }
            }
        });

        // Handle remove photo button
        document.addEventListener('click', (e) => {
            const removeBtn = e.target.closest('.remove-photo');
            if (removeBtn) {
                e.preventDefault();
                removeBtn.closest('.photo-preview').remove();

                // Update file input
                const photoInput = document.getElementById('fieldPhotos');
                const dt = new DataTransfer();
                const files = photoInput.files;
                const filename = removeBtn.dataset.filename;

                for (let i = 0; i < files.length; i++) {
                    if (files[i].name !== filename) {
                        dt.items.add(files[i]);
                    }
                }

                photoInput.files = dt.files;
            }
        });
    },

    /**
     * Set up utility event listeners
     */
    setupUtilityEvents: function () {
        // Update total price when duration changes
        const bookingHours = DOM.get('booking').hours;
        if (bookingHours) {
            bookingHours.addEventListener('change', () => {
                PageManager.updateTotalPrice();
            });
        }

        // Toggle Instapay upload field
        const bookingPaymentMethod = DOM.get('booking').paymentMethod;
        const paymentUploadGroup = DOM.get('booking').paymentUploadGroup;
        const paymentScreenshot = DOM.get('booking').paymentScreenshot;

        const togglePaymentUpload = () => {
            const shouldShowUpload = bookingPaymentMethod && bookingPaymentMethod.value === 'instapay';
            if (paymentUploadGroup) {
                paymentUploadGroup.style.display = shouldShowUpload ? 'flex' : 'none';
            }
            if (paymentScreenshot) {
                paymentScreenshot.required = shouldShowUpload;
            }
        };

        if (bookingPaymentMethod) {
            bookingPaymentMethod.addEventListener('change', togglePaymentUpload);
            togglePaymentUpload();
        }

        // Date change for booking
        const bookingDate = DOM.get('booking').date;
        if (bookingDate) {
            bookingDate.addEventListener('change', () => {
                PageManager.loadTimeSlots();
            });
        }

        // Handle pagination clicks
        document.addEventListener('click', (e) => {
            const paginationLink = e.target.closest('.pagination-link[data-page]');
            if (paginationLink) {
                e.preventDefault();
                const page = parseInt(paginationLink.dataset.page);
                PageManager.loadFieldList(page);
            }
        });

        // Keyboard navigation
        document.addEventListener('keydown', (e) => {
            // Close modals with Escape key
            if (e.key === 'Escape') {
                const activeModal = document.querySelector('.modal.active');
                if (activeModal) {
                    activeModal.classList.remove('active');
                    activeModal.setAttribute('aria-hidden', 'true');
                }
            }

            // Navigate with arrow keys in time slots
            if (e.target.classList.contains('time-slot') &&
                !e.target.classList.contains('booked')) {
                if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                    e.preventDefault();
                    this.handleTimeSlotKeyboardNav(e.target, e.key);
                }
            }
        });
    },

    /**
     * Set minimum date for date inputs to today
     */
    setMinDateForInputs: function () {
        const today = new Date().toISOString().split('T')[0];
        const dateInputs = document.querySelectorAll('input[type="date"]');

        dateInputs.forEach(input => {
            input.setAttribute('min', today);
        });
    },

    /**
     * Handle login form submission
     * @param {HTMLFormElement} form - Login form element
     */
    handleLoginFormSubmit: async function (form) {
        const email = document.getElementById('loginEmail').value;
        const password = document.getElementById('loginPassword').value;

        // Basic validation
        if (!Utils.validateEmail(email)) {
            this.showFormError(form, 'Please enter a valid email address');
            return;
        }

        if (!password) {
            this.showFormError(form, 'Please enter your password');
            return;
        }

        // Show loading state
        this.showFormLoading(form, 'Logging in...');

        const remember = document.getElementById('loginRemember').checked;
        const result = await API.login(email, password, remember);
        RememberMe.save(email, remember && !!(result && result.success));

        this.hideFormLoading(form);

        if (result && result.success) {
            // Update AppState
            AppState.setUser(result.user);

            // Show success message
            this.showFormSuccess(form, 'Login successful!');

            // Update the session immediately; no reload or waiting period is needed.
            const modal = DOM.get('modals').login;
            modal.classList.remove('active');
            modal.setAttribute('aria-hidden', 'true');
            form.reset();

            if (AppState.currentPage === 'ownerDashboardPage') {
                PageManager.loadDashboardContent();
            } else if (result.user.role === 'owner' || result.user.role === 'admin') {
                window.location.hash = 'ownerDashboardPage';
            }
        } else {
            this.showFormError(form, result?.message || 'Login failed');
        }
    },

    /**
     * Handle register form submission
     * @param {HTMLFormElement} form - Register form element
     */
    handleRegisterFormSubmit: async function (form) {
        const name = document.getElementById('registerName').value;
        const email = document.getElementById('registerEmail').value;
        const password = document.getElementById('registerPassword').value;
        const role = document.getElementById('registerRole').value;

        // Basic validation
        if (!Utils.validateName(name)) {
            this.showFormError(form, 'Name must be 2-60 letters (spaces, dots, hyphens allowed)');
            return;
        }

        if (!Utils.validateEmail(email)) {
            this.showFormError(form, 'Please enter a valid email address');
            return;
        }

        if (!Utils.validatePassword(password)) {
            this.showFormError(form, 'Password needs 6+ characters with at least one letter and one number');
            return;
        }

        if (!role) {
            this.showFormError(form, 'Please select your role');
            return;
        }

        // Show loading state
        // Show loading state
        this.showFormLoading(form, 'Creating account...');

        let registrationData;
        if (role === 'owner') {
            const formData = new FormData();
            formData.append('full_name', name);
            formData.append('email', email);
            formData.append('password', password);
            formData.append('role', role);

            const idFile = document.getElementById('verificationId').files[0];
            const contractFile = document.getElementById('verificationContract').files[0];

            if (idFile) formData.append('verification_id', idFile);
            if (contractFile) formData.append('verification_contract', contractFile);

            registrationData = formData;
        } else {
            registrationData = {
                full_name: name,
                email: email,
                password: password,
                role: role
            };
        }

        const result = await API.register(registrationData);

        this.hideFormLoading(form);

        if (result && result.success) {
            // Registration already starts a PHP session. Activate the UI immediately.
            AppState.setUser(result.user);
            this.showFormSuccess(form, 'Account created successfully!');

            const modal = DOM.get('modals').register;
            modal.classList.remove('active');
            modal.setAttribute('aria-hidden', 'true');
            form.reset();

            if (result.user.role === 'owner') {
                window.location.hash = 'ownerDashboardPage';
            }
        } else {
            this.showFormError(form, result?.message || 'Registration failed');
        }
    },

    /**
     * Handle booking form submission
     * @param {HTMLFormElement} form - Booking form element
     */
    handleBookingFormSubmit: async function (form) {
        if (!AppState.user) {
            this.showFormError(form, 'Please login to make a booking');
            API.showLoginModal();
            return;
        }

        const date = document.getElementById('bookingDate').value;
        const hours = document.getElementById('bookingHours').value;
        const selectedTimeSlot = document.querySelector('.time-slot.selected');
        const paymentMethod = document.getElementById('bookingPaymentMethod').value;
        const paymentScreenshot = document.getElementById('paymentScreenshot');
        const selectedFile = paymentScreenshot && paymentScreenshot.files ? paymentScreenshot.files[0] : null;

        // Validation
        if (!date) {
            this.showFormError(form, 'Please select a date');
            return;
        }

        if (!selectedTimeSlot) {
            this.showFormError(form, 'Please select a time slot');
            return;
        }

        if (!AppState.currentFieldId) {
            this.showFormError(form, 'No field selected');
            return;
        }

        const selectedTime = String(selectedTimeSlot.dataset.time || selectedTimeSlot.textContent || '').trim();
        const normalizedSelectedTime = selectedTime.includes(':') ? selectedTime : `${selectedTime}:00`;
        const timeParts = normalizedSelectedTime.split(':');
        const startHour = parseInt(timeParts[0], 10);
        const endHour = startHour + parseInt(hours, 10);

        if (endHour > 24) {
            this.showFormError(form, 'Please choose a shorter booking duration for the selected time slot');
            return;
        }

        const endTime = `${endHour}:00`;

        if (paymentMethod === 'instapay' && !selectedFile) {
            this.showFormError(form, 'Please upload a screenshot for Instapay payment');
            return;
        }

        const bookingData = new FormData();
        bookingData.append('field_id', AppState.currentFieldId);
        bookingData.append('booking_date', date.trim());
        bookingData.append('start_time', timeParts.length === 2 ? `${normalizedSelectedTime}:00` : normalizedSelectedTime);
        bookingData.append('end_time', `${endTime}:00`);
        bookingData.append('duration_hours', parseInt(hours, 10));
        bookingData.append('payment_method', paymentMethod);
        if (selectedFile) {
            bookingData.append('payment_screenshot', selectedFile);
        }

        // Show loading state
        this.showFormLoading(form, 'Processing booking...');

        const result = await API.createBooking(bookingData);

        this.hideFormLoading(form);

        if (result && result.success) {
            // Show success message
            this.showBookingSuccess(form, result.booking);

            // Reset form after delay
            setTimeout(() => {
                form.reset();
                const paymentMethodSelect = DOM.get('booking').paymentMethod;
                const paymentUploadGroup = DOM.get('booking').paymentUploadGroup;
                const paymentScreenshotInput = DOM.get('booking').paymentScreenshot;
                if (paymentMethodSelect) {
                    paymentMethodSelect.value = 'cash';
                }
                if (paymentUploadGroup) {
                    paymentUploadGroup.style.display = 'none';
                }
                if (paymentScreenshotInput) {
                    paymentScreenshotInput.value = '';
                    paymentScreenshotInput.required = false;
                }
                DOM.get('booking').totalPrice.value = '';
                document.querySelectorAll('.time-slot').forEach(slot => {
                    slot.classList.remove('selected');
                    slot.setAttribute('aria-pressed', 'false');
                });
            }, 3000);
        } else {
            this.showFormError(form, result?.message || 'Booking failed');
        }
    },

    /**
     * Handle add field form submission
     * @param {HTMLFormElement} form - Add field form element
     */
    handleAddFieldFormSubmit: function (form) {
        if (!AppState.user) {
            this.showFormError(form, 'Please login to add a field');
            API.showLoginModal();
            return;
        }

        // Get payment methods
        const paymentMethods = Array.from(form.querySelectorAll('input[name="field_payment_method"]:checked')).map(cb => cb.value);

        // Get form data
        const fieldData = {
            name: document.getElementById('fieldName').value,
            location: document.getElementById('fieldLocation').value,
            address: document.getElementById('fieldLocation').value,
            price_per_hour: parseFloat(document.getElementById('fieldPrice').value),
            capacity: document.getElementById('fieldCapacity').value,
            description: document.getElementById('fieldDescription').value,
            sport_type: document.getElementById('fieldSport').value,
            max_booking_hours: parseInt(document.getElementById('fieldMaxHours').value, 10) || 8,
            instapay_account: document.getElementById('fieldInstapayAccount').value,
            instapay_name: document.getElementById('fieldInstapayName').value,
            payment_methods: paymentMethods
        };

        // Get photo files
        const photoInput = document.getElementById('fieldPhotos');
        const files = photoInput.files;

        if (!fieldData.name || !fieldData.location || !fieldData.price_per_hour || !fieldData.capacity || !fieldData.description) {
            this.showFormError(form, 'Please fill in all required fields');
            return;
        }

        this.showFormLoading(form, 'Adding field...');

        // Create field first
        API.addField(fieldData).then(result => {
            if (result && result.success) {
                // If photos are selected, upload them
                if (files.length > 0) {
                    this.uploadFieldPhotos(result.field_id, files, form);
                } else {
                    this.hideFormLoading(form);
                    this.showFormSuccess(form, 'Field added successfully!');

                    setTimeout(() => {
                        form.reset();
                        document.getElementById('photoPreviewContainer').innerHTML = '';
                    }, 1500);
                }
            } else {
                this.hideFormLoading(form);
                this.showFormError(form, result?.message || 'Failed to add field');
            }
        }).catch(error => {
            this.hideFormLoading(form);
            this.showFormError(form, 'Error adding field: ' + error.message);
        });
    },

    /**
     * Upload photos for a field
     * @param {number} fieldId - Field ID
     * @param {FileList} files - Photo files to upload
     * @param {HTMLFormElement} form - Form element
     */
    uploadFieldPhotos: function (fieldId, files, form) {
        const uploadPromises = [];

        for (let file of files) {
            const fileFormData = new FormData();
            fileFormData.append('field_id', fieldId);
            fileFormData.append('photo', file);

            console.log('Uploading photo for field', fieldId, 'to', API.baseURL); // Debug

            uploadPromises.push(
                fetch((API.baseURL.replace(/\/$/, '') + '/upload.php'), {
                    method: 'POST',
                    body: fileFormData,
                    credentials: 'include'
                }).then(response => {
                    console.log('Upload response status:', response.status); // Debug
                    return response.json();
                })
            );
        }

        Promise.all(uploadPromises).then(results => {
            this.hideFormLoading(form);
            this.showFormSuccess(form, 'Field and photos added successfully!');

            setTimeout(() => {
                form.reset();
                document.getElementById('photoPreviewContainer').innerHTML = '';
            }, 1500);
        }).catch(error => {
            this.hideFormLoading(form);
            this.showFormError(form, 'Some photos failed to upload. Field was created, but please try uploading photos again.');
        });
    },

    /**
     * Handle profile form submission
     * @param {HTMLFormElement} form - Profile form element
     */
    handleProfileFormSubmit: async function (form) {
        const name = document.getElementById('profileName').value.trim();
        const phone = document.getElementById('profilePhone').value.trim();
        if (!Utils.validateName(name)) {
            this.showFormError(form, 'Name must be 2-60 letters (spaces, dots, hyphens allowed)');
            return;
        }
        if (phone && !Utils.validatePhone(phone)) {
            this.showFormError(form, 'Enter an Egyptian mobile number, e.g. 01012345678');
            return;
        }
        this.showFormLoading(form, 'Updating profile...');
        try {
            const result = await API.updateProfile(name, phone);
            this.hideFormLoading(form);
            if (result && result.success) {
                Object.assign(AppState.user, { full_name: result.user.full_name, phone: result.user.phone });
                this.showFormSuccess(form, result.message);
            } else {
                this.showFormError(form, (result && result.message) || 'Update failed');
            }
        } catch (error) {
            this.hideFormLoading(form);
            this.showFormError(form, error.message || 'Update failed');
        }
    },

    /**
     * Handle keyboard navigation for time slots
     * @param {Element} currentSlot - Current time slot element
     * @param {string} key - Keyboard key pressed
     */
    handleTimeSlotKeyboardNav: function (currentSlot, key) {
        const slots = Array.from(document.querySelectorAll('.time-slot:not(.booked)'));
        const currentIndex = slots.indexOf(currentSlot);
        let newIndex;

        if (key === 'ArrowRight') {
            newIndex = (currentIndex + 1) % slots.length;
        } else if (key === 'ArrowLeft') {
            newIndex = (currentIndex - 1 + slots.length) % slots.length;
        }

        if (newIndex !== undefined) {
            // Remove selection from all slots
            slots.forEach(slot => {
                slot.classList.remove('selected');
                slot.setAttribute('aria-pressed', 'false');
            });

            // Add selection to new slot
            slots[newIndex].classList.add('selected');
            slots[newIndex].setAttribute('aria-pressed', 'true');
            slots[newIndex].focus();

            // Update total price
            PageManager.updateTotalPrice();
        }
    },

    /**
     * Show form error message
     * @param {HTMLFormElement} form - Form element
     * @param {string} message - Error message
     */
    showFormError: function (form, message) {
        this.removeFormMessages(form);

        const errorElement = DOM.createElement('div', {
            'class': 'form-error',
            'role': 'alert',
            'aria-live': 'assertive'
        }, message);

        form.insertBefore(errorElement, form.firstChild);

        // Auto-remove after 5 seconds
        setTimeout(() => {
            if (errorElement.parentNode === form) {
                form.removeChild(errorElement);
            }
        }, 5000);
    },

    /**
     * Show form success message
     * @param {HTMLFormElement} form - Form element
     * @param {string} message - Success message
     */
    showFormSuccess: function (form, message) {
        this.removeFormMessages(form);

        const successElement = DOM.createElement('div', {
            'class': 'form-success',
            'role': 'status',
            'aria-live': 'polite'
        }, message);

        form.insertBefore(successElement, form.firstChild);
    },

    /**
     * Show booking success message
     * @param {HTMLFormElement} form - Booking form element
     * @param {Object} booking - Booking object
     */
    showBookingSuccess: function (form, booking) {
        this.removeFormMessages(form);

        const successHTML = `
            <div class="booking-success" role="status" aria-live="polite">
                <h4>Booking Confirmed!</h4>
                <div class="booking-details">
                    <p><strong>Booking ID:</strong> ${booking.id}</p>
                    <p><strong>Date:</strong> ${Utils.formatDate(booking.booking_date)}</p>
                    <p><strong>Time:</strong> ${booking.start_time} (${booking.duration_hours} hours)</p>
                    <p><strong>Total:</strong> $${booking.total_price}</p>
                </div>
                <p>You will receive a confirmation email shortly.</p>
            </div>
        `;

        const successElement = DOM.createElement('div', {}, successHTML);
        form.insertBefore(successElement, form.firstChild);
    },

    /**
     * Show form loading state
     * @param {HTMLFormElement} form - Form element
     * @param {string} message - Loading message
     */
    showFormLoading: function (form, message = 'Loading...') {
        this.removeFormMessages(form);

        const submitButton = form.querySelector('button[type="submit"]');
        if (submitButton) {
            submitButton.disabled = true;
            submitButton.innerHTML = `<i class="fas fa-spinner fa-spin" aria-hidden="true"></i> ${message}`;
        }
    },

    /**
     * Hide form loading state
     * @param {HTMLFormElement} form - Form element
     */
    hideFormLoading: function (form) {
        const submitButton = form.querySelector('button[type="submit"]');
        if (submitButton) {
            submitButton.disabled = false;
            submitButton.innerHTML = submitButton.textContent.includes('Book Now') ? 'Book Now' : 'Submit';
        }
    },

    /**
     * Remove all form messages
     * @param {HTMLFormElement} form - Form element
     */
    removeFormMessages: function (form) {
        const messages = form.querySelectorAll('.form-error, .form-success, .booking-success');
        messages.forEach(message => {
            if (message.parentNode === form) {
                form.removeChild(message);
            }
        });
    }
};

// ===== GLOBAL ERROR HANDLER =====
/**
 * Handle application errors gracefully
 */
function handleGlobalErrors() {
    window.addEventListener('error', (event) => {
        console.error('Global error:', event.error);
    });

    window.addEventListener('unhandledrejection', (event) => {
        console.error('Unhandled promise rejection:', event.reason);
        event.preventDefault();
    });
}

/**
 * Test connection to backend
 */
async function testConnection() {
    try {
        console.log('Testing connection to:', API.baseURL);
        const response = await fetch(`${API.baseURL}/auth.php?action=check_session`, {
            credentials: 'include'
        });
        const data = await response.json();
        console.log('Connection test result:', data);
    } catch (error) {
        console.error('Connection test failed:', error);
    }
}

// ===== APPLICATION INITIALIZATION =====

/**
 * Initialize the application when DOM is fully loaded
 */
function initializeApplication() {
    // Check if DOM is already loaded
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            EventHandlers.init();
            testConnection();
        });
    } else {
        EventHandlers.init();
        testConnection();
    }
}

/**
 * Remember me (front-end part)
 * Stores the e-mail address on this device when the box is ticked and
 * pre-fills the login form next time. form.reset() restores these defaults.
 * The password is never stored.
 */
const RememberMe = {
    KEY: 'playzone_remembered_email',

    save: function (email, remember) {
        try {
            if (remember) {
                localStorage.setItem(this.KEY, email);
            } else {
                localStorage.removeItem(this.KEY);
            }
        } catch (e) { /* storage blocked (private mode): ignore */ }
    },

    apply: function () {
        let email = null;
        try { email = localStorage.getItem(this.KEY); } catch (e) { /* ignore */ }
        const emailInput = document.getElementById('loginEmail');
        const box = document.getElementById('loginRemember');
        if (email && emailInput && box) {
            emailInput.defaultValue = email;
            emailInput.value = email;
            box.defaultChecked = true;
            box.checked = true;
        }
    }
};

/**
 * Forgot password flow: login modal -> reset modal -> request to the server.
 */
const ForgotPassword = {
    init: function () {
        const login = document.getElementById('loginModal');
        const reset = document.getElementById('forgotModal');
        const form = document.getElementById('forgotForm');
        if (!login || !reset || !form) return;

        const swap = (from, to) => {
            from.classList.remove('active');
            from.setAttribute('aria-hidden', 'true');
            to.classList.add('active');
            to.setAttribute('aria-hidden', 'false');
        };

        document.getElementById('forgotPasswordLink').addEventListener('click', (e) => {
            e.preventDefault();
            const typed = document.getElementById('loginEmail').value;
            document.getElementById('forgotEmail').value = typed;
            swap(login, reset);
        });
        document.getElementById('backToLoginLink').addEventListener('click', (e) => {
            e.preventDefault();
            swap(reset, login);
        });
        document.getElementById('forgotModalClose').addEventListener('click', () => {
            reset.classList.remove('active');
            reset.setAttribute('aria-hidden', 'true');
        });
        reset.addEventListener('click', (e) => {
            if (e.target === reset) {
                reset.classList.remove('active');
                reset.setAttribute('aria-hidden', 'true');
            }
        });

        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const email = document.getElementById('forgotEmail').value.trim();
            if (!Utils.validateEmail(email)) {
                EventHandlers.showFormError(form, 'Please enter a valid email address');
                return;
            }
            EventHandlers.showFormLoading(form, 'Sending...');
            const result = await API.forgotPassword(email);
            EventHandlers.hideFormLoading(form);

            if (result && result.success) {
                EventHandlers.showFormSuccess(form, result.message || 'If this email is registered, a reset link has been sent.');
            } else if (!result || !result.message || /invalid action/i.test(result.message)) {
                // The server does not provide password reset yet
                EventHandlers.showFormError(form, 'Password reset is not available yet. Please contact support.');
            } else {
                EventHandlers.showFormError(form, result.message);
            }
        });
    }
};

// Initialize error handling
handleGlobalErrors();

RememberMe.apply();
ForgotPassword.init();

// Initialize the application
initializeApplication();

// Export modules for testing (if needed)
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        AppState,
        Utils,
        PageManager,
        EventHandlers,
        DOM,
        API
    };
}