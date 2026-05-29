document.addEventListener("DOMContentLoaded", () => {
    // State Store
    let games = [];
    let selectedGame = null;
    let nominals = [];
    let selectedNominal = null;
    let selectedPayment = null;
    let appliedCoupon = null;
    
    // Elements
    const gamesGrid = document.getElementById("games-grid");
    const checkoutSection = document.getElementById("checkout-section");
    
    const stepIdTitle = document.getElementById("step-id-title");
    const userIdLabel = document.getElementById("user-id-label");
    const userIdInput = document.getElementById("user-id");
    const zoneIdContainer = document.getElementById("zone-id-container");
    const zoneIdLabel = document.getElementById("zone-id-label");
    const zoneIdInput = document.getElementById("zone-id");
    
    const nominalsGrid = document.getElementById("nominals-grid");
    const paymentsGrid = document.getElementById("payments-grid");
    const whatsappInput = document.getElementById("whatsapp-number");
    
    // Coupon Elements
    const couponInput = document.getElementById("coupon-code");
    const applyCouponBtn = document.getElementById("apply-coupon-btn");
    const couponMessage = document.getElementById("coupon-message");
    
    // Summary Sidebar Elements
    const summaryGame = document.getElementById("summary-game");
    const summaryItem = document.getElementById("summary-item");
    const summaryUserId = document.getElementById("summary-userid");
    const summaryPayment = document.getElementById("summary-payment");
    const summaryFee = document.getElementById("summary-fee");
    const summaryCouponRow = document.getElementById("summary-coupon-row");
    const summaryCoupon = document.getElementById("summary-coupon");
    const summaryTotal = document.getElementById("summary-total");
    const submitBtn = document.getElementById("submit-btn");
    
    // Modal Elements
    const checkoutModal = document.getElementById("checkout-modal");
    const modalCloseBtn = document.getElementById("modal-close-btn");
    const modalBodyContent = document.getElementById("modal-body-content");

    // Initialize - Fetch Games List
    fetchGames();

    async function fetchGames() {
        try {
            const response = await fetch("/api/games");
            games = await response.json();
            renderGamesGrid();
        } catch (error) {
            console.error("Gagal mengambil data game:", error);
            gamesGrid.innerHTML = `
                <div style="grid-column: 1/-1; text-align: center; color: var(--danger); padding: 2rem;">
                    Gagal memuat game. Silakan segarkan halaman.
                </div>
            `;
        }
    }

    // Render Games selection grid
    function renderGamesGrid() {
        gamesGrid.innerHTML = "";
        
        games.forEach(game => {
            const card = document.createElement("div");
            card.className = "glass-card game-card";
            card.dataset.id = game.id;
            
            // Build custom local logo based on game name
            let letter = game.name[0];
            card.innerHTML = `
                <div style="width:100%; height:130px; border-radius:12px; margin-bottom:1rem; background: linear-gradient(135deg, var(--bg-dark) 0%, var(--primary) 100%); display:flex; align-items:center; justify-content:center; font-size:4rem; font-weight:800; border:1px solid var(--border-glass); transition: var(--transition-smooth);">
                    ${letter}
                </div>
                <div class="game-info">
                    <div class="game-title">${game.name}</div>
                    <div class="game-category">${game.category}</div>
                </div>
            `;
            
            card.addEventListener("click", () => selectGame(game));
            gamesGrid.appendChild(card);
        });
    }

    // Handle game card click
    async function selectGame(game) {
        selectedGame = game;
        selectedNominal = null;
        clearCoupon();
        
        // Highlight active card
        document.querySelectorAll(".game-card").forEach(c => {
            c.classList.remove("selected");
            if (c.dataset.id === game.id) {
                c.classList.add("selected");
            }
        });
        
        // Setup Dynamic Inputs Label and Placeholders
        stepIdTitle.textContent = `Masukkan ID ${game.name}`;
        userIdLabel.textContent = game.id_placeholder;
        userIdInput.placeholder = game.id_placeholder;
        userIdInput.value = "";
        
        if (game.zone_placeholder) {
            zoneIdContainer.style.display = "flex";
            zoneIdLabel.textContent = game.zone_placeholder;
            zoneIdInput.placeholder = game.zone_placeholder;
            zoneIdInput.value = "";
        } else {
            zoneIdContainer.style.display = "none";
            zoneIdInput.value = "";
        }
        
        // Fetch and load items
        nominalsGrid.innerHTML = '<div style="grid-column:1/-1; color:var(--text-muted);">Memuat item...</div>';
        checkoutSection.style.display = "grid";
        
        // Scroll to checkout form smoothly
        checkoutSection.scrollIntoView({ behavior: "smooth", block: "start" });
        
        try {
            const response = await fetch(`/api/games/${game.id}/nominals`);
            nominals = await response.json();
            renderNominalsGrid();
        } catch (error) {
            console.error("Gagal memuat item top up:", error);
            nominalsGrid.innerHTML = '<div style="grid-column:1/-1; color:var(--danger);">Gagal memuat item top up.</div>';
        }
        
        updateSummary();
    }

    // Render Nominals selection grid
    function renderNominalsGrid() {
        nominalsGrid.innerHTML = "";
        
        nominals.forEach(item => {
            const el = document.createElement("div");
            el.className = "nominal-item";
            el.dataset.id = item.id;
            
            // Discount percentage calculation
            const discountPct = Math.round((1 - (item.price / item.original_price)) * 100);
            
            el.innerHTML = `
                ${discountPct > 0 ? `<span class="promo-badge">Hemat ${discountPct}%</span>` : ""}
                <span class="nominal-name">${item.name}</span>
                <div>
                    <div class="nominal-original-price">Rp ${formatRupiah(item.original_price)}</div>
                    <div class="nominal-price">Rp ${formatRupiah(item.price)}</div>
                </div>
            `;
            
            el.addEventListener("click", () => {
                selectedNominal = item;
                clearCoupon();
                document.querySelectorAll(".nominal-item").forEach(i => i.classList.remove("selected"));
                el.classList.add("selected");
                updateSummary();
            });
            
            nominalsGrid.appendChild(el);
        });
    }

    // Handle payment option clicks
    document.querySelectorAll(".payment-item").forEach(item => {
        item.addEventListener("click", () => {
            selectedPayment = item.dataset.method;
            document.querySelectorAll(".payment-item").forEach(p => p.classList.remove("selected"));
            item.classList.add("selected");
            updateSummary();
        });
    });

    // Coupon Validation Click Handler
    applyCouponBtn.addEventListener("click", async () => {
        if (!selectedNominal) {
            alert("Harap pilih nominal top up terlebih dahulu sebelum menerapkan kupon.");
            return;
        }
        const code = couponInput.value.trim().toUpperCase();
        if (!code) {
            alert("Harap masukkan kode kupon.");
            return;
        }

        applyCouponBtn.disabled = true;
        applyCouponBtn.textContent = "...";
        couponMessage.textContent = "";
        couponMessage.style.color = "";

        try {
            const response = await fetch("/api/coupon/validate", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ code, price: selectedNominal.price })
            });
            const data = await response.json();

            if (data.error) {
                appliedCoupon = null;
                couponMessage.textContent = data.error;
                couponMessage.style.color = "var(--danger)";
            } else {
                appliedCoupon = data;
                couponMessage.textContent = `Kupon ${data.code} berhasil dipasang! Diskon Rp ${formatRupiah(data.discount_amount)}`;
                couponMessage.style.color = "var(--success)";
            }
        } catch (error) {
            console.error("Gagal validasi kupon:", error);
            appliedCoupon = null;
            couponMessage.textContent = "Koneksi terputus saat memvalidasi kupon.";
            couponMessage.style.color = "var(--danger)";
        } finally {
            applyCouponBtn.disabled = false;
            applyCouponBtn.textContent = "Terapkan";
            updateSummary();
        }
    });

    function clearCoupon() {
        appliedCoupon = null;
        couponInput.value = "";
        couponMessage.textContent = "";
        couponMessage.style.color = "";
    }

    // Form inputs change listeners
    userIdInput.addEventListener("input", updateSummary);
    zoneIdInput.addEventListener("input", updateSummary);
    whatsappInput.addEventListener("input", updateSummary);

    // Get Admin fee based on method
    function getAdminFee(method) {
        if (!method) return 0;
        switch (method) {
            case "gopay":
            case "dana":
            case "ovo":
                return 0;
            case "bca":
            case "mandiri":
                return 1000;
            case "alfamart":
                return 2500;
            default:
                return 0;
        }
    }

    // Get Clean Payment Name
    function getPaymentLabel(method) {
        if (!method) return "";
        switch (method) {
            case "gopay": return "GoPay E-Wallet";
            case "dana": return "DANA E-Wallet";
            case "ovo": return "OVO E-Wallet";
            case "bca": return "BCA Bank Transfer";
            case "mandiri": return "Mandiri VA";
            case "alfamart": return "Alfamart Outlet";
            default: return method.toUpperCase();
        }
    }

    // Format Number to Indonesian IDR format
    function formatRupiah(number) {
        return new Intl.NumberFormat("id-ID").format(number);
    }

    // Update the purchase summary sidebar card
    function updateSummary() {
        summaryGame.textContent = selectedGame ? selectedGame.name : "-";
        summaryItem.textContent = selectedNominal ? selectedNominal.name : "-";
        
        // Show account details
        let uid = userIdInput.value.trim();
        let zid = zoneIdInput.value.trim();
        if (uid) {
            summaryUserId.textContent = zid ? `${uid} (${zid})` : uid;
        } else {
            summaryUserId.textContent = "-";
        }
        
        // Payment
        summaryPayment.textContent = selectedPayment ? getPaymentLabel(selectedPayment) : "-";
        
        // Admin Fee
        const fee = getAdminFee(selectedPayment);
        summaryFee.textContent = selectedPayment ? `Rp ${formatRupiah(fee)}` : "Rp 0";
        
        // Deduct coupon discount
        let itemPrice = selectedNominal ? selectedNominal.price : 0;
        let discount = 0;
        if (appliedCoupon && selectedNominal) {
            discount = appliedCoupon.discount_amount;
            summaryCouponRow.style.display = "table-row";
            summaryCoupon.textContent = `-Rp ${formatRupiah(discount)}`;
        } else {
            summaryCouponRow.style.display = "none";
        }

        // Final total
        let totalVal = itemPrice > 0 ? (itemPrice - discount + fee) : 0;
        summaryTotal.textContent = totalVal > 0 ? `Rp ${formatRupiah(totalVal)}` : "Rp 0";
        
        // Validate and toggle Submit Button
        const isGameSelected = !!selectedGame;
        const isUserIdFilled = uid.length > 0;
        const isZoneIdFilled = selectedGame && selectedGame.zone_placeholder ? zid.length > 0 : true;
        const isNominalSelected = !!selectedNominal;
        const isPaymentSelected = !!selectedPayment;
        const isWhatsappFilled = whatsappInput.value.trim().length >= 9;

        if (isGameSelected && isUserIdFilled && isZoneIdFilled && isNominalSelected && isPaymentSelected && isWhatsappFilled) {
            submitBtn.disabled = false;
        } else {
            submitBtn.disabled = true;
        }
    }

    // Submit Top Up order
    submitBtn.addEventListener("click", async () => {
        submitBtn.disabled = true;
        submitBtn.innerHTML = "Memproses Transaksi...";
        
        const payload = {
            game_id: selectedGame.id,
            user_id: userIdInput.value.trim(),
            zone_id: zoneIdInput.value.trim(),
            item_id: selectedNominal.id,
            payment_method: selectedPayment,
            whatsapp: whatsappInput.value.trim(),
            coupon_code: appliedCoupon ? appliedCoupon.code : ""
        };

        try {
            const response = await fetch("/api/topup", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(payload)
            });

            const data = await response.json();
            
            if (data.error) {
                alert(`Error: ${data.error}`);
                updateSummary();
            } else {
                showCheckoutReceipt(data);
            }
        } catch (error) {
            console.error("Gagal melakukan topup:", error);
            alert("Terjadi kesalahan koneksi saat top up. Silakan coba lagi.");
            updateSummary();
        }
    });

    // Populate and display checkout receipt modal
    function showCheckoutReceipt(invoice) {
        const isEwallet = ["gopay", "dana", "ovo"].includes(invoice.payment_method);
        const adminFee = getAdminFee(invoice.payment_method);
        const totalPrice = invoice.price + adminFee;
        
        let targetAccount = invoice.zone_id ? `${invoice.user_id} (Zone ${invoice.zone_id})` : invoice.user_id;
        
        let couponDiscountRow = "";
        if (invoice.discount_amount > 0) {
            couponDiscountRow = `
                <tr style="color: var(--success);">
                    <td>Diskon Kupon (${invoice.coupon_code})</td>
                    <td>-Rp ${formatRupiah(invoice.discount_amount)}</td>
                </tr>
            `;
        }

        let checkoutContent = `
            <div style="text-align: center; margin-bottom: 1.5rem;">
                <p style="color: var(--success); font-weight: 700; margin-bottom: 0.25rem;">Invoice Berhasil Dibuat!</p>
                <h4 style="font-size: 1.4rem; font-weight: 800; color: var(--accent);">${invoice.invoice_id}</h4>
                <p style="font-size: 0.8rem; color: var(--text-muted);">Simpan kode invoice ini untuk mengecek status pesanan Anda.</p>
            </div>
            
            <table class="summary-table" style="margin-bottom: 1.5rem;">
                <tr>
                    <td>Game</td>
                    <td>${invoice.game_name}</td>
                </tr>
                <tr>
                    <td>Target Akun</td>
                    <td>${targetAccount}</td>
                </tr>
                <tr>
                    <td>Item Top Up</td>
                    <td>${invoice.item_name}</td>
                </tr>
                <tr>
                    <td>Metode Pembayaran</td>
                    <td>${getPaymentLabel(invoice.payment_method)}</td>
                </tr>
                ${couponDiscountRow}
                <tr class="total-row">
                    <td>Total Tagihan</td>
                    <td>Rp ${formatRupiah(totalPrice)}</td>
                </tr>
            </table>
        `;

        if (isEwallet) {
            checkoutContent += `
                <div style="display:flex; flex-direction:column; align-items:center; margin-bottom:1.5rem;">
                    <p style="font-size:0.9rem; font-weight:600; text-align:center; margin-bottom:0.75rem;">Scan QRIS Untuk Bayar:</p>
                    <div class="qr-container">
                        <img src="qris.jpg" alt="QRIS KiosGame" style="width: 100%; max-width: 150px; height: auto; display: block;">
                        <div class="qr-caption">QRIS KIOSGAME</div>
                    </div>
                </div>
            `;
        } else if (["bca", "mandiri"].includes(invoice.payment_method)) {
            const vaNumber = invoice.payment_method === "bca" ? "800128" + invoice.whatsapp.slice(-6) : "900118" + invoice.whatsapp.slice(-6);
            checkoutContent += `
                <div style="padding:1rem; background:rgba(255,255,255,0.03); border:1px solid var(--border-glass); border-radius:8px; margin-bottom:1.5rem; text-align:center;">
                    <p style="font-size:0.85rem; color:var(--text-muted); margin-bottom:0.25rem;">Virtual Account Transfer:</p>
                    <h3 style="font-size:1.4rem; font-weight:800; color:var(--secondary); letter-spacing:1px; margin-bottom:0.5rem;">${vaNumber}</h3>
                    <p style="font-size:0.8rem; color:var(--text-dim);">Silakan transfer nominal pas melalui m-Banking atau ATM.</p>
                </div>
            `;
        } else { // Alfamart
            checkoutContent += `
                <div style="padding:1rem; background:rgba(255,255,255,0.03); border:1px solid var(--border-glass); border-radius:8px; margin-bottom:1.5rem; text-align:center;">
                    <p style="font-size:0.85rem; color:var(--text-muted); margin-bottom:0.25rem;">Kode Pembayaran Kasir:</p>
                    <h3 style="font-size:1.4rem; font-weight:800; color:var(--accent); letter-spacing:1px; margin-bottom:0.5rem;">KIOSALFA${invoice.whatsapp.slice(-4)}</h3>
                    <p style="font-size:0.8rem; color:var(--text-dim);">Tunjukkan kode ini ke kasir Alfamart dan bayar tagihan Anda.</p>
                </div>
            `;
        }

        checkoutContent += `
            <div style="display: flex; gap: 1rem;">
                <button class="action-btn" id="modal-track-btn" style="background: linear-gradient(135deg, var(--bg-dark) 0%, rgba(255,255,255,0.08) 100%); border: 1px solid var(--border-glass); box-shadow:none;">
                    Tutup
                </button>
                <button class="action-btn" id="modal-status-redirect-btn">
                    Cek Status
                </button>
            </div>
        `;

        modalBodyContent.innerHTML = checkoutContent;
        checkoutModal.classList.add("active");

        // Action Handlers inside Modal
        document.getElementById("modal-track-btn").onclick = () => {
            checkoutModal.classList.remove("active");
            resetForm();
        };

        document.getElementById("modal-status-redirect-btn").onclick = () => {
            window.location.href = `status.html?invoice=${invoice.invoice_id}`;
        };
    }

    // Reset checkout form
    function resetForm() {
        selectedGame = null;
        selectedNominal = null;
        selectedPayment = null;
        clearCoupon();
        
        userIdInput.value = "";
        zoneIdInput.value = "";
        whatsappInput.value = "";
        
        document.querySelectorAll(".game-card").forEach(c => c.classList.remove("selected"));
        document.querySelectorAll(".payment-item").forEach(p => p.classList.remove("selected"));
        checkoutSection.style.display = "none";
        
        window.scrollTo({ top: 0, behavior: "smooth" });
        updateSummary();
    }

    // Close Modal Event Listener
    modalCloseBtn.addEventListener("click", () => {
        checkoutModal.classList.remove("active");
        resetForm();
    });
});
