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

    setCurrentDashboardTab: function (tabId) {
        this.currentDashboardTab = tabId;
        this.dispatchStateChange('dashboardTabChanged', { tabId });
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
            options.body = JSON.stringify(data);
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
    async login(email, password) {
        return await this.request('auth.php', 'POST', {
            action: 'login',
            email,
            password
        });
    },

    async register(userData) {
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
            applyFilters: document.getElementById('applyFiltersBtn')
        };

        // Modals
        this.cache.modals = {
            login: document.getElementById('loginModal'),
            register: document.getElementById('registerModal'),
            loginClose: document.getElementById('loginModalClose'),
            registerClose: document.getElementById('registerModalClose')
        };

        // Forms
        this.cache.forms = {
            login: document.getElementById('loginForm'),
            register: document.getElementById('registerForm'),
            booking: document.getElementById('bookingForm')
        };

        // Content containers
        this.cache.containers = {
            featuredFields: document.getElementById('featuredFieldsContainer'),
            fieldList: document.getElementById('fieldListContainer'),
            pagination: document.getElementById('paginationContainer'),
            fieldGallery: document.getElementById('fieldGallery'),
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

    queryAll: function (selector) {
        return document.querySelectorAll(selector);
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
        return `$${amount}/hr`;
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
     * Generate random available time slots
     */
    generateTimeSlots: function () {
        const timeSlots = [];
        const startHour = 9;
        const endHour = 12;

        for (let hour = startHour; hour <= endHour; hour++) {
            const timeString = `${hour.toString().padStart(2, '0')}:00`;
            const available = Math.random() > 0.3;

            timeSlots.push({
                time: timeString,
                available: available
            });
        }

        return timeSlots;
    },

    /**
     * Check if element is in viewport
     */
    isElementInViewport: function (element) {
        const rect = element.getBoundingClientRect();
        return (
            rect.top >= 0 &&
            rect.left >= 0 &&
            rect.bottom <= (window.innerHeight || document.documentElement.clientHeight) &&
            rect.right <= (window.innerWidth || document.documentElement.clientWidth)
        );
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
                frameborder="0" 
                style="border:0; border-radius: 8px;" 
                src="https://maps.google.com/maps?q=${mapQuery}&z=15&ie=UTF8&output=embed" 
                allowfullscreen>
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
                            <div class="field-meta">
                                <span class="field-price">${Utils.formatCurrency(field.price_per_hour)}</span>
                                <div class="field-rating">
                                    ${Utils.generateStarRating(field.rating)}
                                    <span class="sr-only">Rating: ${field.rating} out of 5 stars</span>
                                    <span aria-hidden="true">${field.rating}</span>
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
                                <div class="field-meta">
                                    <span class="field-price">${Utils.formatCurrency(field.price_per_hour)}</span>
                                    <div class="field-rating">
                                        ${Utils.generateStarRating(field.rating)}
                                        <span class="sr-only">Rating: ${field.rating} out of 5 stars</span>
                                        <span aria-hidden="true">${field.rating}</span>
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
                ${Utils.generateStarRating(field.rating)}
                <span class="sr-only">Rating: ${field.rating} out of 5 stars</span>
                <span aria-hidden="true">${field.rating}</span>
            `;
        }
        if (details.capacity) details.capacity.textContent = field.capacity;
        if (details.description) details.description.textContent = field.description;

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
                    frameborder="0" 
                    style="border:0; min-height: 350px;" 
                    src="https://maps.google.com/maps?q=${mapQuery}&z=16&ie=UTF8&output=embed" 
                    allowfullscreen>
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

        const timeSlots = [];
        const startHour = 9;
        const endHour = 22;

        for (let hour = startHour; hour < endHour; hour++) {
            const timeString = `${hour.toString().padStart(2, '0')}:00`;
            const isBooked = bookedSlots.some(slot => slot.start_time.startsWith(timeString));

            timeSlots.push({
                time: timeString,
                available: !isBooked
            });
        }

        let timeSlotsHTML = '';

        timeSlots.forEach(slot => {
            const slotClass = slot.available ? 'time-slot' : 'time-slot booked';
            const ariaLabel = slot.available ? `Book at ${slot.time}` : `${slot.time} - Booked`;

            timeSlotsHTML += `
                <button type="button" class="${slotClass}" 
                        ${!slot.available ? 'disabled' : ''}
                        aria-label="${ariaLabel}">
                    ${slot.time}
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
                            <th>Date</th>
                            <th>Time</th>
                            <th>Duration</th>
                            <th>Total Price</th>
                            <th>Status</th>
                        </tr>
                    </thead>
                    <tbody>
        `;

        bookings.forEach(booking => {
            bookingsHtml += `
                <tr>
                    <td>${booking.field_name}</td>
                    <td>${Utils.formatDate(booking.booking_date)}</td>
                    <td>${booking.start_time}</td>
                    <td>${booking.duration_hours} hrs</td>
                    <td>$${booking.total_price}</td>
                    <td><span class="status-badge status-${booking.status}">${booking.status}</span></td>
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
                        <label for="fieldPrice" class="form-label">Price per Hour ($)</label>
                        <input type="number" class="form-input" id="fieldPrice" min="0" step="0.01" required />
                    </div>
                    <div class="form-group">
                        <label for="fieldCapacity" class="form-label">Capacity</label>
                        <select class="form-select" id="fieldCapacity" required>
                            <option value="">Select capacity</option>
                            <option value="5v5">5v5</option>
                            <option value="7v7">7v7</option>
                            <option value="11v11">11v11</option>
                        </select>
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
                            <input type="email" class="form-input" id="profileEmail" value="${AppState.user?.email || ''}" required />
                        </div>
                    </div>
                </div>
                <button type="submit" class="btn btn-primary">Update Profile</button>
            </form>
        `;
    }
};

// ===== EVENT HANDLERS MODULE =====
const EventHandlers = {
    /**
     * Initialize all event listeners
     */
    init: function () {
        // Initialize DOM cache
        DOM.init();

        // Set up all event listeners
        this.setupNavigationEvents();
        this.setupModalEvents();
        this.setupFormEvents();
        this.setupFieldInteractions();
        this.setupDashboardEvents();
        this.setupPhotoPreview();
        this.handleFieldControls();
        this.setupUtilityEvents();
        this.setupHistoryManagement();

        // Initialize featured fields
        PageManager.loadFeaturedFields();

        // Set today's date as minimum for date inputs
        this.setMinDateForInputs();

        // Handle initial page load based on URL
        this.handleInitialPageLoad();

        // Check user session
        this.checkUserSession();

        // Update navbar when user state changes
        AppState.addEventListener('userChanged', (data) => {
            this.updateAuthUI(data.user);
        });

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
        const isOwnerOrAdmin = user && (user.role === 'owner' || user.role === 'admin');

        if (ownerDashboardLink) {
            ownerDashboardLink.style.display = isOwnerOrAdmin ? 'block' : 'none';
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
            if (dashboardBtn) dashboardBtn.style.display = 'inline-block';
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
            if (dashboardBtn) {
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

        // Close modal buttons
        if (modals.loginClose) {
            modals.loginClose.addEventListener('click', () => {
                modals.login.classList.remove('active');
                modals.login.setAttribute('aria-hidden', 'true');
            });
        }

        if (modals.registerClose) {
            modals.registerClose.addEventListener('click', () => {
                modals.register.classList.remove('active');
                modals.register.setAttribute('aria-hidden', 'true');
            });
        }

        // Close modals when clicking outside
        window.addEventListener('click', (e) => {
            if (e.target === modals.login) {
                modals.login.classList.remove('active');
                modals.login.setAttribute('aria-hidden', 'true');
            }
            if (e.target === modals.register) {
                modals.register.classList.remove('active');
                modals.register.setAttribute('aria-hidden', 'true');
            }
            if (DOM.get('modals').editField && e.target === DOM.get('modals').editField) {
                DOM.get('modals').editField.classList.remove('active');
            }
        });

        // Close modals with Escape key
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                if (modals.login.classList.contains('active')) {
                    modals.login.classList.remove('active');
                    modals.login.setAttribute('aria-hidden', 'true');
                }
                if (modals.register.classList.contains('active')) {
                    modals.register.classList.remove('active');
                    modals.register.setAttribute('aria-hidden', 'true');
                }
            }
        });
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
            const data = {
                action: 'edit', // Ensure action is set for backend
                field_id: fieldId,
                name: form.querySelector('#editFieldName').value,
                location: form.querySelector('#editFieldLocation').value,
                price_per_hour: form.querySelector('#editFieldPrice').value,
                capacity: form.querySelector('#editFieldCapacity').value,
                description: form.querySelector('#editFieldDescription').value,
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
        document.addEventListener('submit', (e) => {
            if (e.target.id === 'addFieldForm') {
                e.preventDefault();
                this.handleAddFieldFormSubmit(e.target);
            }

            if (e.target.id === 'profileForm') {
                e.preventDefault();
                this.handleProfileFormSubmit(e.target);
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

        const result = await API.login(email, password);

        this.hideFormLoading(form);

        if (result && result.success) {
            // Update AppState
            AppState.setUser(result.user);

            // Show success message
            this.showFormSuccess(form, 'Login successful!');

            // Close modal after delay
            setTimeout(() => {
                const modal = DOM.get('modals').login;
                modal.classList.remove('active');
                modal.setAttribute('aria-hidden', 'true');
                form.reset();

                // Reload dashboard if on dashboard page
                if (AppState.currentPage === 'ownerDashboardPage') {
                    PageManager.loadDashboardContent();
                }
            }, 1500);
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
        if (!name || name.length < 2) {
            this.showFormError(form, 'Please enter your full name');
            return;
        }

        if (!Utils.validateEmail(email)) {
            this.showFormError(form, 'Please enter a valid email address');
            return;
        }

        if (!password || password.length < 6) {
            this.showFormError(form, 'Password must be at least 6 characters long');
            return;
        }

        if (!role) {
            this.showFormError(form, 'Please select your role');
            return;
        }

        // Show loading state
        this.showFormLoading(form, 'Creating account...');

        const result = await API.register({
            full_name: name,
            email: email,
            password: password,
            role: role
        });

        this.hideFormLoading(form);

        if (result && result.success) {
            // Show success message
            this.showFormSuccess(form, 'Account created successfully!');

            // Close modal after delay
            setTimeout(() => {
                const modal = DOM.get('modals').register;
                modal.classList.remove('active');
                modal.setAttribute('aria-hidden', 'true');
                form.reset();
            }, 1500);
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

        const time = selectedTimeSlot.textContent;
        const startTime = time;
        const endTime = `${parseInt(time.split(':')[0]) + parseInt(hours)}:00`;

        const bookingData = {
            field_id: AppState.currentFieldId,
            booking_date: date,
            start_time: startTime,
            end_time: endTime,
            duration_hours: parseInt(hours)
        };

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

        // Get form data
        const fieldData = {
            name: document.getElementById('fieldName').value,
            location: document.getElementById('fieldLocation').value,
            address: document.getElementById('fieldLocation').value,
            price_per_hour: parseFloat(document.getElementById('fieldPrice').value),
            capacity: document.getElementById('fieldCapacity').value,
            description: document.getElementById('fieldDescription').value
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
    handleProfileFormSubmit: function (form) {
        // Simulate profile update
        this.showFormLoading(form, 'Updating profile...');

        setTimeout(() => {
            this.hideFormLoading(form);
            this.showFormSuccess(form, 'Profile updated successfully!');
        }, 1000);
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

// Initialize error handling
handleGlobalErrors();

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