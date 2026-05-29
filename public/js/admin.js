document.addEventListener("DOMContentLoaded", () => {
    // State Store
    let transactions = [];
    let priceSettings = [];
    
    // Elements
    const statRevenue = document.getElementById("stat-revenue");
    const statSuccess = document.getElementById("stat-success");
    const statPending = document.getElementById("stat-pending");
    const statFailed = document.getElementById("stat-failed");
    
    const searchInput = document.getElementById("admin-search-input");
    const refreshBtn = document.getElementById("refresh-btn");
    const logoutBtn = document.getElementById('logout-btn');
    const tableBody = document.getElementById("admin-transactions-table-body");
    const priceSettingsTableBody = document.getElementById("price-settings-table-body");
    const currentPasswordInput = document.getElementById('current-password');
    const newPasswordInput = document.getElementById('new-password');
    const confirmPasswordInput = document.getElementById('confirm-password');
    const changePasswordBtn = document.getElementById('change-password-btn');
    const changePasswordMessage = document.getElementById('change-password-message');
    let csrfToken = '';

    // Initialize: Load Dashboard
    loadDashboard();

    // Refresh Button Event Listener
    refreshBtn.addEventListener("click", () => {
        loadDashboard();
    });

    logoutBtn.addEventListener('click', async () => {
        logoutBtn.disabled = true;
        logoutBtn.textContent = 'Logout...';
        try {
            await fetch('/api/admin/logout', { method: 'POST', headers: { 'X-CSRF-Token': csrfToken } });
        } catch (error) {
            console.error('Gagal logout:', error);
        }
        window.location.href = '/admin-login.html';
    });

    // Local table filtering search handler
    searchInput.addEventListener("input", () => {
        renderTable();
    });

    changePasswordBtn.addEventListener('click', async () => {
        changePasswordMessage.textContent = '';
        changePasswordMessage.style.color = '';

        const currentPassword = currentPasswordInput.value.trim();
        const newPassword = newPasswordInput.value.trim();
        const confirmPassword = confirmPasswordInput.value.trim();

        if (!currentPassword || !newPassword || !confirmPassword) {
            changePasswordMessage.textContent = 'Semua field password harus diisi.';
            changePasswordMessage.style.color = 'var(--danger)';
            return;
        }

        changePasswordBtn.disabled = true;
        changePasswordBtn.textContent = 'Menyimpan...';

        const response = await fetch('/api/admin/password', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-CSRF-Token': csrfToken
            },
            body: JSON.stringify({
                current_password: currentPassword,
                new_password: newPassword,
                confirm_password: confirmPassword
            })
        });

        const data = await response.json();
        if (response.ok && data.success) {
            changePasswordMessage.textContent = data.message || 'Password berhasil diperbarui.';
            changePasswordMessage.style.color = 'var(--success)';
            currentPasswordInput.value = '';
            newPasswordInput.value = '';
            confirmPasswordInput.value = '';
        } else {
            changePasswordMessage.textContent = data.error || 'Gagal memperbarui password.';
            changePasswordMessage.style.color = 'var(--danger)';
        }

        changePasswordBtn.disabled = false;
        changePasswordBtn.textContent = 'Ganti Password';
    });

    async function loadDashboard() {
        refreshBtn.disabled = true;
        refreshBtn.textContent = "Menyegarkan...";
        
        await fetchAdminSession();
        await Promise.all([
            fetchStats(),
            fetchTransactions(),
            fetchNominals()
        ]);
        
        refreshBtn.disabled = false;
        refreshBtn.textContent = "Segarkan Data";
    }

    async function fetchAdminSession() {
        try {
            const response = await fetch('/api/admin/session');
            if (!response.ok) {
                window.location.href = '/admin-login.html';
                return;
            }
            const data = await response.json();
            csrfToken = data.csrf_token || '';
        } catch (error) {
            console.error('Gagal memuat sesi admin:', error);
            window.location.href = '/admin-login.html';
        }
    }

    async function fetchStats() {
        try {
            const response = await fetch("/api/admin/stats");
            const data = await response.json();
            
            statRevenue.textContent = `Rp ${formatRupiah(data.total_revenue)}`;
            statSuccess.textContent = data.success_count;
            statPending.textContent = data.pending_count;
            statFailed.textContent = data.failed_count;
        } catch (error) {
            console.error("Gagal memuat statistik admin:", error);
        }
    }

    async function fetchTransactions() {
        try {
            const response = await fetch("/api/admin/transactions");
            transactions = await response.json();
            renderTable();
        } catch (error) {
            console.error("Gagal memuat daftar transaksi:", error);
            tableBody.innerHTML = `
                <tr>
                    <td colspan="9" style="text-align: center; color: var(--danger); padding: 2rem;">
                        Gagal mengambil data transaksi. Silakan coba lagi.
                    </td>
                </tr>
            `;
        }
    }

    async function fetchNominals() {
        try {
            const response = await fetch("/api/admin/nominals");
            priceSettings = await response.json();
            renderPriceSettings();
        } catch (error) {
            console.error("Gagal memuat pengaturan harga:", error);
            priceSettingsTableBody.innerHTML = `
                <tr>
                    <td colspan="5" style="text-align: center; color: var(--danger); padding: 2rem;">
                        Gagal memuat pengaturan harga.
                    </td>
                </tr>
            `;
        }
    }

    function renderTable() {
        const filterText = searchInput.value.toLowerCase().trim();
        tableBody.innerHTML = "";

        // Filter transactions based on search text
        const filtered = transactions.filter(t => {
            return t.invoice_id.toLowerCase().includes(filterText) ||
                   t.user_id.toLowerCase().includes(filterText) ||
                   t.game_name.toLowerCase().includes(filterText) ||
                   t.whatsapp.includes(filterText);
        });

        if (filtered.length === 0) {
            tableBody.innerHTML = `
                <tr>
                    <td colspan="9" style="text-align: center; color: var(--text-muted); padding: 2rem;">
                        Tidak ada transaksi ditemukan.
                    </td>
                </tr>
            `;
            return;
        }

        filtered.forEach(t => {
            const row = document.createElement("tr");
            
            // Format datetime
            const dateObj = new Date(t.created_at);
            const dateStr = isNaN(dateObj.getTime()) ? t.created_at : dateObj.toLocaleString("id-ID", {
                dateStyle: "short",
                timeStyle: "short"
            });
            
            // Status Badge
            let badgeClass = "pending";
            if (t.status.toLowerCase() === "success") badgeClass = "success";
            if (t.status.toLowerCase() === "failed") badgeClass = "failed";
            
            const badgeHTML = `<span class="status-badge ${badgeClass}">${t.status}</span>`;
            
            // Target Account formatting
            const targetAccount = t.zone_id ? `${t.user_id} (${t.zone_id})` : t.user_id;

            // Action Buttons
            let actionHTML = '<span style="color: var(--text-dim); font-size: 0.8rem;">-</span>';
            if (t.status.toLowerCase() === "pending") {
                actionHTML = `
                    <div class="btn-group">
                        <button class="admin-action-btn btn-success" data-id="${t.invoice_id}" data-action="Success">Selesai</button>
                        <button class="admin-action-btn btn-danger" data-id="${t.invoice_id}" data-action="Failed">Gagalkan</button>
                    </div>
                `;
            }

            row.innerHTML = `
                <td>${dateStr}</td>
                <td style="font-weight: 700; color: var(--secondary);">${t.invoice_id}</td>
                <td>${t.game_name}</td>
                <td style="font-family: monospace; font-size:0.95rem;">${targetAccount}</td>
                <td style="font-weight: 600;">${t.item_name}</td>
                <td>
                    <div style="color: var(--accent); font-weight: 600;">Rp ${formatRupiah(t.price)}</div>
                    ${t.discount_amount > 0 ? `<div style="font-size: 0.75rem; color: var(--success); font-weight: 500;">Kupon: ${t.coupon_code} (-Rp ${formatRupiah(t.discount_amount)})</div>` : ''}
                </td>
                <td>${t.whatsapp}</td>
                <td>${badgeHTML}</td>
                <td>${actionHTML}</td>
            `;

            tableBody.appendChild(row);
        });

        // Attach action buttons event listeners
        document.querySelectorAll(".admin-action-btn").forEach(btn => {
            btn.addEventListener("click", async (e) => {
                const id = e.target.dataset.id;
                const action = e.target.dataset.action;
                
                // Confirm action
                if (!confirm(`Apakah Anda yakin ingin menandai transaksi ${id} sebagai ${action.toUpperCase()}?`)) {
                    return;
                }
                
                e.target.disabled = true;
                e.target.textContent = "...";
                
                await updateTransactionStatus(id, action);
            });
        });
    }

    function renderPriceSettings() {
        priceSettingsTableBody.innerHTML = "";

        if (!priceSettings || priceSettings.length === 0) {
            priceSettingsTableBody.innerHTML = `
                <tr>
                    <td colspan="5" style="text-align: center; color: var(--text-muted); padding: 2rem;">
                        Tidak ada pengaturan harga ditemukan.
                    </td>
                </tr>
            `;
            return;
        }

        priceSettings.forEach(item => {
            const row = document.createElement("tr");
            row.innerHTML = `
                <td>${item.game_name}</td>
                <td>${item.name}</td>
                <td><input type="number" min="0" class="price-input" data-id="${item.id}" data-field="price" value="${item.price}" style="width:100%; padding: 0.6rem 0.75rem; border-radius: 8px; border: 1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.04); color: var(--text);" /></td>
                <td><input type="number" min="0" class="price-input" data-id="${item.id}" data-field="original_price" value="${item.original_price}" style="width:100%; padding: 0.6rem 0.75rem; border-radius: 8px; border: 1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.04); color: var(--text);" /></td>
                <td><button class="admin-action-btn btn-success nominal-save-btn" data-id="${item.id}">Simpan</button></td>
            `;
            priceSettingsTableBody.appendChild(row);
        });

        document.querySelectorAll('.nominal-save-btn').forEach(button => {
            button.addEventListener('click', async (e) => {
                const nominalId = e.target.dataset.id;
                const row = e.target.closest('tr');
                const priceInput = row.querySelector('[data-field="price"]');
                const originalInput = row.querySelector('[data-field="original_price"]');

                const newPrice = parseInt(priceInput.value, 10);
                const newOriginalPrice = parseInt(originalInput.value, 10);

                if (isNaN(newPrice) || isNaN(newOriginalPrice) || newPrice < 0 || newOriginalPrice < 0) {
                    alert('Harga harus di angka positif.');
                    return;
                }

                e.target.disabled = true;
                e.target.textContent = 'Menyimpan...';

                const updatedItem = await updateNominalPrice(nominalId, newPrice, newOriginalPrice);
                if (updatedItem && !updatedItem.error) {
                    const index = priceSettings.findIndex(item => item.id === updatedItem.id);
                    if (index !== -1) {
                        priceSettings[index] = updatedItem;
                    }
                    renderPriceSettings();
                } else {
                    alert(updatedItem.error || 'Gagal menyimpan harga.');
                    e.target.disabled = false;
                    e.target.textContent = 'Simpan';
                }
            });
        });
    }

    async function updateNominalPrice(nominalId, price, originalPrice) {
        try {
            const response = await fetch(`/api/admin/nominals/${nominalId}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRF-Token': csrfToken
                },
                body: JSON.stringify({ price, original_price: originalPrice })
            });
            return await response.json();
        } catch (error) {
            console.error('Gagal update harga nominal:', error);
            return { error: 'Koneksi gagal saat menyimpan harga.' };
        }
    }

    async function updateTransactionStatus(invoiceId, status) {
        try {
            const response = await fetch(`/api/admin/transactions/${invoiceId}/status`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "X-CSRF-Token": csrfToken
                },
                body: JSON.stringify({ status })
            });

            const data = await response.json();
            
            if (data.error) {
                alert(`Gagal memperbarui status: ${data.error}`);
            } else {
                // Refresh both table and stats
                await loadDashboard();
            }
        } catch (error) {
            console.error("Gagal memperbarui transaksi:", error);
            alert("Terjadi kesalahan koneksi saat memperbarui status transaksi.");
        }
    }

    // Helper functions
    function formatRupiah(number) {
        return new Intl.NumberFormat("id-ID").format(number);
    }
});
