document.addEventListener("DOMContentLoaded", () => {
    // Elements
    const searchInput = document.getElementById("invoice-search-input");
    const searchBtn = document.getElementById("search-btn");
    const resultCard = document.getElementById("status-result-card");
    const errorMessage = document.getElementById("error-message");
    
    // Result details elements
    const resInvoiceId = document.getElementById("res-invoice-id");
    const resStatusBadge = document.getElementById("res-status-badge");
    const resGame = document.getElementById("res-game");
    const resItem = document.getElementById("res-item");
    const resAccount = document.getElementById("res-account");
    const resPayment = document.getElementById("res-payment");
    const resWhatsapp = document.getElementById("res-whatsapp");
    const resDate = document.getElementById("res-date");
    const resPrice = document.getElementById("res-price");
    const resCouponRow = document.getElementById("res-coupon-row");
    const resCouponLabel = document.getElementById("res-coupon-label");
    const resCouponVal = document.getElementById("res-coupon-val");
    const paymentInstructions = document.getElementById("payment-instructions");

    // Initialize: Check URL parameters
    const urlParams = new URLSearchParams(window.location.search);
    const invoiceQuery = urlParams.get("invoice");
    if (invoiceQuery) {
        searchInput.value = invoiceQuery;
        fetchStatus(invoiceQuery);
    }

    // Click search handler
    searchBtn.addEventListener("click", () => {
        const query = searchInput.value.trim();
        if (!query) {
            alert("Harap masukkan kode invoice terlebih dahulu.");
            return;
        }
        fetchStatus(query);
    });

    // Enter key press listener
    searchInput.addEventListener("keypress", (e) => {
        if (e.key === "Enter") {
            const query = searchInput.value.trim();
            if (query) fetchStatus(query);
        }
    });

    async function fetchStatus(invoiceId) {
        searchBtn.disabled = true;
        searchBtn.textContent = "Mencari...";
        resultCard.style.display = "none";
        errorMessage.style.display = "none";

        try {
            const response = await fetch(`/api/status/${invoiceId}`);
            const data = await response.json();

            if (data.error || !data.invoice_id) {
                // Not found
                errorMessage.style.display = "block";
            } else {
                // Populate and display result card
                populateResult(data);
                resultCard.style.display = "block";
            }
        } catch (error) {
            console.error("Gagal mengambil status transaksi:", error);
            alert("Terjadi kesalahan koneksi saat memuat status. Silakan coba lagi.");
        } finally {
            searchBtn.disabled = false;
            searchBtn.textContent = "Cari Transaksi";
        }
    }

    function populateResult(invoice) {
        resInvoiceId.textContent = invoice.invoice_id;
        
        // Status badge configuration
        resStatusBadge.className = "status-badge";
        resStatusBadge.textContent = invoice.status;
        if (invoice.status.toLowerCase() === "pending") {
            resStatusBadge.classList.add("pending");
        } else if (invoice.status.toLowerCase() === "success") {
            resStatusBadge.classList.add("success");
        } else {
            resStatusBadge.classList.add("failed");
        }

        resGame.textContent = invoice.game_name;
        resItem.textContent = invoice.item_name;
        resAccount.textContent = invoice.zone_id ? `${invoice.user_id} (${invoice.zone_id})` : invoice.user_id;
        resPayment.textContent = getPaymentLabel(invoice.payment_method);
        resWhatsapp.textContent = invoice.whatsapp;

        // Render coupon details if present
        if (invoice.discount_amount && invoice.discount_amount > 0) {
            resCouponRow.style.display = "table-row";
            resCouponLabel.textContent = `Potongan Kupon (${invoice.coupon_code})`;
            resCouponVal.textContent = `-Rp ${formatRupiah(invoice.discount_amount)}`;
        } else {
            resCouponRow.style.display = "none";
        }
        
        // Format ISO Date
        const dateObj = new Date(invoice.created_at);
        resDate.textContent = isNaN(dateObj.getTime()) ? invoice.created_at : dateObj.toLocaleString("id-ID", {
            dateStyle: "medium",
            timeStyle: "short"
        });
        
        // Compute total
        const fee = getAdminFee(invoice.payment_method);
        const totalPrice = invoice.price + fee;
        resPrice.textContent = `Rp ${formatRupiah(totalPrice)}`;

        // Dynamic Payment Instructions
        let instructionsHTML = "";
        const statusClean = invoice.status.toLowerCase();
        
        if (statusClean === "pending") {
            instructionsHTML = `
                <p style="font-weight: 700; color: var(--warning); margin-bottom: 0.5rem;">⏱️ Menunggu Pembayaran</p>
                <p style="margin-bottom: 0.5rem; line-height:1.4;">Silakan selesaikan pembayaran tagihan Anda sebesar <strong>Rp ${formatRupiah(totalPrice)}</strong>.</p>
            `;
            
            if (["gopay", "dana", "ovo"].includes(invoice.payment_method)) {
                instructionsHTML += `
                    <div style="display:flex; flex-direction:column; align-items:center; margin: 1rem 0; padding: 1rem; background: white; border-radius: 8px; width: 170px; margin-left: auto; margin-right: auto;">
                        <img src="qris.jpg" alt="QRIS KiosGame" style="width: 100%; max-width: 150px; height: auto; display: block;">
                        <span style="font-size: 0.7rem; font-weight: 700; color: #080415; margin-top: 0.5rem; text-transform: uppercase;">QRIS KIOSGAME</span>
                    </div>
                    <p style="font-size: 0.8rem; color: var(--text-muted); text-align: center;">Gunakan aplikasi E-Wallet Anda untuk men-scan kode QRIS di atas. Pembayaran akan otomatis terverifikasi oleh sistem dalam 1-5 menit.</p>
                `;
            } else if (["bca", "mandiri"].includes(invoice.payment_method)) {
                const va = invoice.payment_method === "bca" ? "800128" + invoice.whatsapp.slice(-6) : "900118" + invoice.whatsapp.slice(-6);
                instructionsHTML += `
                    <p style="font-size: 0.8rem; color: var(--text-muted);">Transfer ke Virtual Account <strong>${invoice.payment_method.toUpperCase()}: ${va}</strong> via ATM atau Mobile Banking. Pembayaran akan terverifikasi secara otomatis.</p>
                `;
            } else {
                instructionsHTML += `
                    <p style="font-size: 0.8rem; color: var(--text-muted);">Datang ke gerai Alfamart terdekat. Sampaikan ke kasir untuk membayar tagihan <em>KiosGame</em> dengan Kode Pembayaran <strong>KIOSALFA${invoice.whatsapp.slice(-4)}</strong>.</p>
                `;
            }
        } else if (statusClean === "success") {
            instructionsHTML = `
                <p style="font-weight: 700; color: var(--success); margin-bottom: 0.5rem;">✔️ Transaksi Sukses & Lunas</p>
                <p style="font-size: 0.85rem; line-height: 1.4; color: var(--text-muted);">
                    Pembayaran Anda telah berhasil diverifikasi. Item <strong>${invoice.item_name}</strong> telah berhasil dikirimkan ke Akun Game <strong>${invoice.user_id}</strong>. 
                    Silakan buka game Anda untuk memeriksa saldo Anda. Terima kasih telah melakukan top up di KiosGame!
                </p>
            `;
        } else { // Failed
            instructionsHTML = `
                <p style="font-weight: 700; color: var(--danger); margin-bottom: 0.5rem;">❌ Transaksi Gagal</p>
                <p style="font-size: 0.85rem; line-height: 1.4; color: var(--text-muted);">
                    Transaksi Anda gagal diproses. Hal ini bisa disebabkan oleh ID Game yang tidak valid atau pembatalan pembayaran. 
                    Jika saldo Anda sudah terpotong namun status gagal, silakan hubungi Customer Support WhatsApp KiosGame.
                </p>
            `;
        }

        paymentInstructions.innerHTML = instructionsHTML;
    }

    // Helper functions
    function getAdminFee(method) {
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

    function getPaymentLabel(method) {
        switch (method) {
            case "gopay": return "GoPay E-Wallet";
            case "dana": return "DANA E-Wallet";
            case "ovo": return "OVO E-Wallet";
            case "bca": return "BCA Bank Transfer";
            case "mandiri": return "Mandiri VA";
            case "alfamart": return "Alfamart Outlet";
            default: return method ? method.toUpperCase() : "";
        }
    }

    function formatRupiah(number) {
        return new Intl.NumberFormat("id-ID").format(number);
    }
});
