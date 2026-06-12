// ============================================================================
// GLOBAL VARIABLES & DATABASE INITIALIZATION
// ============================================================================
let db;
let currentShopID = localStorage.getItem('smartpos_shop_id') || null; 
let shopName = "My Shop"; 
let waNumber = "";

let customersDB = []; 
let productsDB = []; 
let salesHistoryDB = [];
let dueCollectionHistoryDB = []; 
let expensesDB = [];
let holdInvoices = []; 
let cartItems = [];
let trashDB = []; 

let currentCustomerDue = 0; 
let cartTotal = 0;
let currentCostTab = 'daily'; 
let salesChart; 
let advAnalyticsChart;
let activeLedgerCus = ""; 

let currentCaptchaCode = "";
let isMaintenanceActive = false;

// ============================================================================
// SYSTEM LOAD & SKELETON LOADER
// ============================================================================
document.addEventListener("DOMContentLoaded", () => {
    let skeleton = document.getElementById('skeleton-loader');
    if (skeleton) skeleton.style.display = 'flex';
    document.querySelector('.pos-container').style.display = 'none';
    let landing = document.getElementById('saas-landing');
    if (landing) landing.style.display = 'none';

    currentShopID = localStorage.getItem('smartpos_shop_id');
    if (!currentShopID || currentShopID === "null" || currentShopID === "undefined") {
        showLoginPage();
    }
});

window.onload = function() {
    const firebaseConfig = {
        apiKey: "AIzaSyBgMVRoxVXLJCiRny-YQj0Ug-z4g6gt4fQ",
        authDomain: "poss-daad9.firebaseapp.com",
        projectId: "poss-daad9",
        storageBucket: "poss-daad9.firebasestorage.app",
        messagingSenderId: "1056012130294",
        appId: "1:1056012130294:web:351d75ee2b8c9e1f9419d7"
    };

    if (typeof firebase !== 'undefined') {
        if (!firebase.apps.length) firebase.initializeApp(firebaseConfig); 
        db = firebase.firestore();
        // OFFLINE PERSISTENCE ENABLED
        db.enablePersistence().catch(err => console.log("Persistence failed: ", err));
        initializeApp();
    } else {
        console.log("Firebase loaded offline.");
        initializeApp();
    }
};

function initializeApp() {
    currentShopID = localStorage.getItem('smartpos_shop_id');
    
    // FIX 36: Load persistent shop profile data on app start
    if(currentShopID) {
        let savedShopName = localStorage.getItem(`pos_${currentShopID}_shopname`);
        let savedPhone = localStorage.getItem(`pos_${currentShopID}_wanumber`);
        if(savedShopName) shopName = savedShopName;
        if(savedPhone) waNumber = savedPhone;
    }

    if (currentShopID && currentShopID !== "null" && currentShopID !== "undefined") {
        checkSubscription(); 
    }
    
    updateTime(); 
    setInterval(updateTime, 1000); 
    checkNetworkStatus(); 
    window.addEventListener('online', () => {
        checkNetworkStatus();
        saveData(); // Auto sync when net returns
    }); 
    window.addEventListener('offline', checkNetworkStatus);
}

// ============================================================================
// ENCRYPTION & SECURITY
// ============================================================================
function sanitizeInput(str) {
    if (typeof str !== 'string') return str;
    return str.replace(/[&<>"']/g, function(match) {
        const escape = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
        return escape[match];
    });
}
function encryptData(data) {
    try { return btoa(unescape(encodeURIComponent(JSON.stringify(data)))); } 
    catch (e) { return JSON.stringify(data); }
}
function decryptData(dataStr) {
    try { return JSON.parse(decodeURIComponent(escape(atob(dataStr)))); } 
    catch (e) { return JSON.parse(dataStr); }
}

// ============================================================================
// LOGIN SYSTEM
// ============================================================================
function generateCaptcha() {
    const canvas = document.getElementById('captcha-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
    let captcha = "";
    for (let i = 0; i < 6; i++) { captcha += chars[Math.floor(Math.random() * chars.length)]; }
    currentCaptchaCode = captcha; 

    for (let i = 0; i < 7; i++) {
        ctx.beginPath();
        ctx.moveTo(Math.random() * canvas.width, Math.random() * canvas.height);
        ctx.lineTo(Math.random() * canvas.width, Math.random() * canvas.height);
        ctx.strokeStyle = "#94a3b8"; 
        ctx.lineWidth = 1.5;
        ctx.stroke();
    }
    ctx.font = "bold 26px 'Arial', sans-serif";
    ctx.fillStyle = "#0f172a";
    ctx.textBaseline = "middle";
    for(let i = 0; i < captcha.length; i++) {
        ctx.save();
        ctx.translate(25 + (i * 20), 25);
        ctx.rotate((Math.random() - 0.5) * 0.5); 
        ctx.fillText(captcha[i], -10, 0);
        ctx.restore();
    }
}

function showLoginPage() {
    let skeleton = document.getElementById('skeleton-loader');
    if (skeleton) skeleton.style.display = 'none';
    document.querySelector('.pos-container').style.display = 'none';
    let landing = document.getElementById('saas-landing');
    if (landing) { landing.classList.remove('hidden'); landing.style.display = 'flex'; }
    generateCaptcha();
}

function showDashboard() {
    let skeleton = document.getElementById('skeleton-loader');
    if (skeleton) skeleton.style.display = 'none';
    let landing = document.getElementById('saas-landing');
    if (landing) landing.style.display = 'none';
    document.querySelector('.pos-container').style.display = 'flex';
    finalizeUIRender();
}

function activateLicense() {
    let captchaInputElem = document.getElementById('login-captcha-input');
    if (captchaInputElem) {
        let userCaptcha = captchaInputElem.value.trim();
        if (!userCaptcha || userCaptcha !== currentCaptchaCode) {
            alert("❌ CAPTCHA কোড ভুল হয়েছে!");
            generateCaptcha(); 
            return; 
        }
    }

    let keyInput = document.getElementById('license-key-input');
    if (!keyInput) return;
    let key = keyInput.value.trim().toUpperCase();
    if (!key) return alert("❌ License Key দিতে হবে!");

    if (!navigator.onLine) {
        return alert("❌ ইন্টারনেট কানেকশন চেক করুন!");
    }

    db.collection("licenses").doc(key).get().then((doc) => {
        if (doc.exists) {
            let licenseData = doc.data();
            let pass = prompt("🔑 এই লাইসেন্সের পাসওয়ার্ডটি দিন:");
            if (!pass) return;

            if (licenseData.password === pass) {
                localStorage.setItem('smartpos_shop_id', key);
                alert("✅ লগইন সফল হয়েছে!");
                window.location.reload();
            } else { 
                alert("❌ পাসওয়ার্ড ভুল হয়েছে!"); 
            }
        } else { alert("❌ এই নামে কোনো License Key পাওয়া যায়নি!"); }
    }).catch((error) => {
        alert("❌ সার্ভারের সাথে কানেক্ট করা যাচ্ছে না!");
    });
}

function checkSubscription() {
    currentShopID = localStorage.getItem('smartpos_shop_id');
    if (!currentShopID || currentShopID === "null" || currentShopID === "undefined") return showLoginPage();

    if (!navigator.onLine) {
        loadDataAndSync(currentShopID); showDashboard(); return; 
    }
    
    if (db) {
        db.collection('licenses').doc(currentShopID).get().then(doc => {
            if (doc.exists) {
                loadDataAndSync(currentShopID); showDashboard();
            } else { 
                alert("❌ আপনার লাইসেন্সটি ডাটাবেসে পাওয়া যায়নি!"); 
                forceLogout(); 
            }
        }).catch(err => {
            forceLogout();
        });
    }
}

function forceLogout() { localStorage.removeItem('smartpos_shop_id'); currentShopID = null; window.location.reload(); }
function logoutSystem() { if (confirm("লগআউট করতে চান?")) { forceLogout(); } }

// ============================================================================
// DATA SYNC & CLOUD STORAGE
// ============================================================================
function loadDataAndSync(shopId) {
    if (!shopId) return;
    loadSettings(); 
    let localCus = localStorage.getItem(`pos_${shopId}_customers`); if (localCus) customersDB = decryptData(localCus);
    let localProd = localStorage.getItem(`pos_${shopId}_products`); if (localProd) productsDB = decryptData(localProd);
    let localSale = localStorage.getItem(`pos_${shopId}_sales`); if (localSale) salesHistoryDB = decryptData(localSale);
    let localDue = localStorage.getItem(`pos_${shopId}_due_collections`); if (localDue) dueCollectionHistoryDB = decryptData(localDue);
    let localExp = localStorage.getItem(`pos_${shopId}_expenses`); if (localExp) expensesDB = decryptData(localExp);
    
    if (!db || !navigator.onLine) { finalizeUIRender(); return; }
    
    db.collection('shops').doc(shopId).get().then((doc) => {
        if (doc.exists) { 
            let data = doc.data(); 
            if (data.customers && data.customers.length >= customersDB.length) customersDB = data.customers; 
            if (data.products && data.products.length >= productsDB.length) productsDB = data.products; 
            if (data.sales && data.sales.length >= salesHistoryDB.length) salesHistoryDB = data.sales; 
            if (data.due_collections && data.due_collections.length >= dueCollectionHistoryDB.length) dueCollectionHistoryDB = data.due_collections; 
            if (data.expenses && data.expenses.length >= expensesDB.length) expensesDB = data.expenses; 
            
            if(data.settings) {
                localStorage.setItem(`pos_${shopId}_settings`, JSON.stringify(data.settings));
                loadSettings();
            }
            
            if(data.shopName) shopName = data.shopName;
            if(data.waNumber) waNumber = data.waNumber;
            
            localStorage.setItem(`pos_${shopId}_shopname`, shopName); 
            localStorage.setItem(`pos_${shopId}_wanumber`, waNumber);
            localStorage.setItem(`pos_${shopId}_user_name`, data.ownerName || ""); 
            localStorage.setItem(`pos_${shopId}_user_email`, data.email || "");
            
            saveDataLocally(shopId); finalizeUIRender();
        } else { finalizeUIRender(); }
    }).catch(() => finalizeUIRender());
}

function saveData() {
    if (!currentShopID) return;
    saveDataLocally(currentShopID);
    if (navigator.onLine && db) {
        db.collection('shops').doc(currentShopID).set({ 
            customers: customersDB, products: productsDB, sales: salesHistoryDB, 
            due_collections: dueCollectionHistoryDB, expenses: expensesDB, 
            shopName: shopName, waNumber: waNumber, lastSync: new Date().toLocaleString() 
        }, { merge: true }).catch(e => console.log("Cloud save delayed"));
    }
}

function saveDataLocally(shopId) {
    try {
        localStorage.setItem(`pos_${shopId}_customers`, encryptData(customersDB)); 
        localStorage.setItem(`pos_${shopId}_products`, encryptData(productsDB)); 
        localStorage.setItem(`pos_${shopId}_sales`, encryptData(salesHistoryDB)); 
        localStorage.setItem(`pos_${shopId}_due_collections`, encryptData(dueCollectionHistoryDB)); 
        localStorage.setItem(`pos_${shopId}_expenses`, encryptData(expensesDB));
    } catch (e) { console.log("Memory full."); }
}

function finalizeUIRender() {
    applyShopBranding(); renderAllTables(); populateDropdowns(); renderSalesHistory(); updateCostUI(); switchDashboardView('daily'); 
    if (!document.querySelector('.page-section.active')) switchPage('dashboard'); 
    if (document.getElementById('profile') && document.getElementById('profile').classList.contains('active')) loadUserProfileData(); 
}

function applyShopBranding() {
    let shopNameText = currentShopID ? (localStorage.getItem(`pos_${currentShopID}_shopname`) || shopName) : shopName; 
    const logoTextH2 = document.getElementById('main-logo-text');
    if (logoTextH2) { 
        logoTextH2.innerHTML = `<div style="display: flex; align-items: center; justify-content: center; gap: 8px;"><i class="fa-solid fa-store" style="font-size: 24px; color: #38bdf8;"></i><div style="display: flex; flex-direction: column; align-items: flex-start; line-height: 1.2;"><span id="shop-name-display" style="font-weight: bold; font-size: 18px; color: #fff;">${shopNameText}</span><span style="font-size: 10px; color: #cbd5e1; font-weight: normal;">Powered by SmartPOS Pro</span></div></div>`; 
    } 
}

// ============================================================================
// FIX 36: PROFILE PERSISTENCE FIX
// ============================================================================
function saveProfileData() {
    if (!currentShopID) return alert("Please login first!");
    
    let profileName = document.getElementById('profile-user-name') ? document.getElementById('profile-user-name').value : ""; 
    let profileShop = document.getElementById('profile-shop-name') ? document.getElementById('profile-shop-name').value : ""; 
    let profilePhone = document.getElementById('profile-user-phone') ? document.getElementById('profile-user-phone').value : ""; 
    let profileEmail = document.getElementById('profile-user-email') ? document.getElementById('profile-user-email').value : ""; 
    
    // Save to local storage
    localStorage.setItem(`pos_${currentShopID}_user_name`, profileName); 
    localStorage.setItem(`pos_${currentShopID}_shopname`, profileShop); 
    localStorage.setItem(`pos_${currentShopID}_wanumber`, profilePhone); 
    localStorage.setItem(`pos_${currentShopID}_user_email`, profileEmail);
    
    // Update global variables
    shopName = profileShop || "My Shop"; 
    waNumber = profilePhone || ""; 
    
    // Save to cloud
    if (db && navigator.onLine) {
        db.collection('shops').doc(currentShopID).set({
            shopName: shopName,
            waNumber: waNumber,
            ownerName: profileName,
            email: profileEmail
        }, { merge: true });
    }
    
    applyShopBranding(); 
    alert("✅ Profile Info Saved Successfully!");
}

function loadUserProfileData() { 
    let profileName = document.getElementById('profile-user-name'); 
    if (profileName) profileName.value = currentShopID ? (localStorage.getItem(`pos_${currentShopID}_user_name`) || "") : ""; 
    
    let profileShop = document.getElementById('profile-shop-name'); 
    if (profileShop) profileShop.value = currentShopID ? (localStorage.getItem(`pos_${currentShopID}_shopname`) || "My Shop") : "My Shop"; 
    
    let profilePhone = document.getElementById('profile-user-phone'); 
    if (profilePhone) profilePhone.value = currentShopID ? (localStorage.getItem(`pos_${currentShopID}_wanumber`) || "") : ""; 
    
    let profileEmail = document.getElementById('profile-user-email'); 
    if (profileEmail) profileEmail.value = currentShopID ? (localStorage.getItem(`pos_${currentShopID}_user_email`) || "") : ""; 
    
    let profileShopId = document.getElementById('profile-display-shopid'); 
    if (profileShopId) profileShopId.innerText = currentShopID || "Not Logged In"; 
}

function saveSettings() {
    if (!currentShopID) return;
    let settings = { 
        shopAddress: document.getElementById('setting-shop-address') ? document.getElementById('setting-shop-address').value : "", 
        currency: document.getElementById('setting-currency') ? document.getElementById('setting-currency').value : "৳", 
        printSize: document.getElementById('setting-print-size') ? document.getElementById('setting-print-size').value : "thermal"
    };
    localStorage.setItem(`pos_${currentShopID}_settings`, JSON.stringify(settings)); 
    if (db && navigator.onLine) { db.collection('shops').doc(currentShopID).set({ settings: settings }, { merge: true }); }
    alert("✅ Settings Saved!");
}

function loadSettings() {
    let saved = localStorage.getItem(`pos_${currentShopID}_settings`);
    if (saved) { 
        let settings = JSON.parse(saved); 
        if (document.getElementById('setting-shop-address')) document.getElementById('setting-shop-address').value = settings.shopAddress || ""; 
    }
}

// ============================================================================
// CRUD OPERATIONS (PRODUCTS & CUSTOMERS)
// ============================================================================
function openProductModal() { 
    document.getElementById('editProdIndex').value = "-1"; 
    document.getElementById('newProdName').value = ''; 
    document.getElementById('newBuyPrice').value = ''; 
    document.getElementById('newSellPrice').value = ''; 
    document.getElementById('newStock').value = ''; 
    document.getElementById('addProductModal').classList.remove('hidden'); 
}

function saveNewProduct() { 
    const name = sanitizeInput(document.getElementById('newProdName').value.trim()); 
    const buy = parseFloat(document.getElementById('newBuyPrice').value) || 0; 
    const sell = parseFloat(document.getElementById('newSellPrice').value) || 0; 
    const stock = parseFloat(document.getElementById('newStock').value); 
    
    if (!name || isNaN(stock) || isNaN(sell)) return alert("সব তথ্য দিন!"); 
    let editNameRef = document.getElementById('editProdIndex').value; 
    
    if (editNameRef !== "-1") { 
        let p = productsDB.find(prod => prod.name === editNameRef); 
        if (p) { p.name = name; p.buy = buy; p.sell = sell; p.stock = stock; } 
    } else { 
        productsDB.push({ name, barcode: Math.floor(10000000 + Math.random() * 90000000).toString(), stock, buy, sell, unit: 'Pcs' }); 
    } 
    saveData(); 
    document.getElementById('addProductModal').classList.add('hidden'); 
    renderAllTables(); populateDropdowns(); 
}

function editProduct(name) { 
    let p = productsDB.find(prod => prod.name === name); 
    if (!p) return; 
    document.getElementById('editProdIndex').value = name; 
    document.getElementById('newProdName').value = p.name; 
    document.getElementById('newBuyPrice').value = p.buy; 
    document.getElementById('newSellPrice').value = p.sell; 
    document.getElementById('newStock').value = p.stock; 
    document.getElementById('addProductModal').classList.remove('hidden'); 
}

function deleteProduct(name) { 
    if (confirm("প্রোডাক্ট ডিলিট করবেন?")) { 
        productsDB = productsDB.filter(p => p.name !== name); saveData(); renderAllTables(); populateDropdowns(); 
    } 
}

function openCustomerModal() { 
    document.getElementById('editCusIndex').value = "-1"; 
    document.getElementById('newCusName').value = ''; 
    document.getElementById('newCusPhone').value = ''; 
    document.getElementById('newCusDue').value = '0'; 
    document.getElementById('addCustomerModal').classList.remove('hidden'); 
}

function saveNewCustomer() { 
    const name = sanitizeInput(document.getElementById('newCusName').value.trim()); 
    const phone = sanitizeInput(document.getElementById('newCusPhone').value.trim()); 
    const due = parseFloat(document.getElementById('newCusDue').value) || 0; 
    if (!name || !phone) return alert("নাম ও ফোন দিন!"); 
    
    let editIdx = document.getElementById('editCusIndex').value; 
    if (editIdx !== "-1") { 
        let c = customersDB.find(cus => cus.name === editIdx); 
        if (c) { c.name = name; c.phone = phone; c.due = due; } 
    } else { 
        customersDB.push({ name, phone, due }); 
    } 
    saveData(); document.getElementById('addCustomerModal').classList.add('hidden'); renderAllTables(); populateDropdowns(); 
}

function editCustomer(name) { 
    let c = customersDB.find(cus => cus.name === name); if (!c) return; 
    document.getElementById('editCusIndex').value = name; 
    document.getElementById('newCusName').value = c.name; 
    document.getElementById('newCusPhone').value = c.phone; 
    document.getElementById('newCusDue').value = c.due; 
    document.getElementById('addCustomerModal').classList.remove('hidden'); 
}

function deleteCustomer(name) { 
    if (confirm("কাস্টমার ডিলিট করবেন?")) { customersDB = customersDB.filter(c => c.name !== name); saveData(); renderAllTables(); populateDropdowns(); } 
}

// ============================================================================
// BILLING & CART 
// ============================================================================
function handleBarcodeScan(event) { 
    let searchBox = document.getElementById('billing-product-search'); 
    let searchVal = searchBox.value.toLowerCase().trim(); 
    if (event.key === 'Enter') { 
        let product = productsDB.find(p => (p.barcode && p.barcode.toLowerCase() === searchVal) || p.name.toLowerCase() === searchVal); 
        if (product) { 
            addToCart(product.name, 1, product.sell, product.buy); 
            searchBox.value = ''; searchBox.focus(); 
        } else { alert("❌ প্রোডাক্ট পাওয়া যায়নি!"); searchBox.value = ''; searchBox.focus(); } 
    } 
}

function toggleDropdown(id) { document.getElementById(id).classList.toggle('hidden'); }

function selectCustomer(name, dueAmt) { 
    document.getElementById('cus-search-billing').value = name; 
    document.getElementById('cus-dropdown-list').classList.add('hidden'); 
    currentCustomerDue = dueAmt || 0; 
    document.getElementById('bill-prev-due').innerText = `৳ ${currentCustomerDue.toFixed(2)}`; 
    calculateCartTotal(); 
}

// FIX 34: WALK-IN FALLBACK LOGIC
function walkIn() { 
    document.getElementById('cus-search-billing').value = ""; // Default empty
    document.getElementById('cus-dropdown-list').classList.add('hidden'); 
    currentCustomerDue = 0; 
    document.getElementById('bill-prev-due').innerText = `৳ 0`; 
    calculateCartTotal(); 
}

function selectProduct(name, price, buyPrice) { 
    document.getElementById('billing-product-search').value = ""; 
    document.getElementById('prod-dropdown-list').classList.add('hidden'); 
    addToCart(name, 1, price, buyPrice); 
}

function addToCart(name, qty, price, buyPrice) { 
    let existing = cartItems.find(i => i.name === name); 
    if (existing) { existing.qty += parseFloat(qty); } else { 
        if (buyPrice === undefined) { let p = productsDB.find(prod => prod.name === name); buyPrice = p ? p.buy : 0; } 
        cartItems.push({ name, qty: parseFloat(qty), price, buyPrice }); 
    } 
    renderCart(); 
}

function renderCart() { 
    const body = document.getElementById('cart-items'); 
    if (!body) return; 
    body.innerHTML = ''; 
    let subtotal = 0; 
    if (cartItems.length === 0) { 
        body.innerHTML = `<tr><td colspan="5" style="text-align:center;">কোনো প্রোডাক্ট নেই</td></tr>`; 
    } else { 
        cartItems.forEach((item, i) => { 
            let total = item.qty * item.price; 
            subtotal += total; 
            body.innerHTML += `<tr><td>${item.name}</td><td><input type="number" step="any" value="${item.qty}" style="width:60px; padding:2px;" onchange="updateQty(${i}, this.value)"></td><td><input type="number" step="any" value="${item.price}" style="width:60px; padding:2px;" onchange="updateCartPrice(${i}, this.value)"></td><td>${total.toFixed(2)}</td><td><button class="btn btn-danger btn-small" onclick="removeFromCart(${i})">X</button></td></tr>`; 
        }); 
    } 
    cartTotal = subtotal; 
    calculateCartTotal(); 
}

function updateQty(i, val) { let qty = parseFloat(val); if (qty <= 0 || isNaN(qty)) { qty = 1; } cartItems[i].qty = qty; renderCart(); }
function updateCartPrice(i, val) { let p = parseFloat(val); if (p < 0 || isNaN(p)) { p = 0; } cartItems[i].price = p; renderCart(); }
function removeFromCart(i) { cartItems.splice(i, 1); renderCart(); }

function calculateCartTotal() { 
    document.getElementById('bill-subtotal').innerText = `৳ ${cartTotal.toFixed(2)}`; 
    let chk = document.getElementById('chk-prev-due'); 
    let prevDueToAdd = (chk && chk.checked) ? currentCustomerDue : 0; 
    let discInput = document.getElementById('bill-discount'); 
    let discount = parseFloat(discInput ? discInput.value : 0) || 0; 
    let grandTotal = Math.max(0, (cartTotal + prevDueToAdd) - discount); 
    document.getElementById('bill-grand-total').innerText = `Total: ৳ ${grandTotal.toFixed(2)}`; 
    
    let paidInput = document.getElementById('bill-paid'); 
    if (paidInput) { paidInput.value = grandTotal > 0 ? grandTotal.toFixed(2) : ''; } 
    updateDueCalculation(grandTotal); 
}

function updateDueCalculation(gTotal) { 
    let grandTotal = gTotal !== undefined ? gTotal : parseFloat(document.getElementById('bill-grand-total').innerText.replace('Total: ৳ ', '')) || 0; 
    let paidInputElem = document.getElementById('bill-paid'); 
    const paidAmt = parseFloat(paidInputElem ? paidInputElem.value : 0) || 0; 
    let dueAmt = document.getElementById('bill-due-amount'); 
    if (dueAmt) { dueAmt.value = Math.max(0, grandTotal - paidAmt).toFixed(2); } 
}

function clearCart() { if (confirm("কার্ট মুছবেন?")) { cartItems = []; renderCart(); walkIn(); } }

// ============================================================================
// FINALIZING SALE
// ============================================================================
function finalizeSale(action) {
    if (cartItems.length === 0) return alert("কার্ট খালি! কোনো প্রোডাক্ট সিলেক্ট করুন।");
    
    let grandTotal = parseFloat(document.getElementById('bill-grand-total').innerText.replace('Total: ৳ ', '')) || 0; 
    let paidAmt = parseFloat(document.getElementById('bill-paid').value) || 0; 
    let currentDueInput = parseFloat(document.getElementById('bill-due-amount').value) || 0; 
    
    // FIX 34: Auto set Walk-in if empty
    let cusInput = document.getElementById('cus-search-billing').value.trim();
    let cusName = cusInput === "" ? "Walk-in Customer" : cusInput;
    
    let invoiceNo = Math.floor(Math.random() * 90000 + 10000).toString(); 
    let dateObj = new Date(); 
    let date = dateObj.toLocaleString('en-US'); 
    
    let chk = document.getElementById('chk-prev-due'); 
    let pDueAddedToBill = (chk && chk.checked) ? currentCustomerDue : 0; 
    let actualPrevDue = currentCustomerDue || 0; 
    let discInput = document.getElementById('bill-discount'); 
    let discount = parseFloat(discInput ? discInput.value : 0) || 0;
    
    let customerObj = customersDB.find(c => c.name.toLowerCase() === cusName.toLowerCase()); 
    if (!customerObj && cusName.toLowerCase() !== "walk-in customer") { 
        customersDB.push({ name: cusName, phone: "N/A", due: 0 }); 
        customerObj = customersDB[customersDB.length - 1]; 
    }

    let newCustomerDue = actualPrevDue;
    if (customerObj) {
        newCustomerDue = (customerObj.due - pDueAddedToBill) + currentDueInput;
        if (newCustomerDue < 0) newCustomerDue = 0;
    }

    let totalBuyCost = 0; let savedItems = JSON.parse(JSON.stringify(cartItems)); 
    cartItems.forEach(i => { 
        let p = productsDB.find(prod => prod.name === i.name); 
        if (p) p.stock -= i.qty; 
        totalBuyCost += (i.qty * (i.buyPrice || 0)); 
    }); 
    
    let invoiceProfit = grandTotal - totalBuyCost;
    
    salesHistoryDB.unshift({ 
        invoice: "INV-"+invoiceNo, date: date, rawDate: dateObj.getTime(), 
        customer: cusName, total: grandTotal, paid: paidAmt, due: currentDueInput, 
        profit: invoiceProfit, items: savedItems, discount: discount 
    });
    
    if (customerObj) { customerObj.due = newCustomerDue; }
    saveData(); 
    
    alert(`✅ বিল সেভ হয়েছে! ইনভয়েস: INV-${invoiceNo}`); 
    resetBillingPage(); 
}

function resetBillingPage() { 
    renderAllTables(); 
    populateDropdowns(); 
    renderSalesHistory(); 
    cartItems = []; 
    renderCart(); 
    walkIn(); 
    
    // FIX 24: Uncheck previous due checkbox
    let chk = document.getElementById('chk-prev-due');
    if (chk) chk.checked = false;
    
    let discInput = document.getElementById('bill-discount'); 
    if (discInput) discInput.value = ''; 
}

// ============================================================================
// ALL REMAINING RENDER FUNCTIONS
// ============================================================================
function renderAllTables() {
    const prodBody = document.getElementById('prod-list-body'); 
    if (prodBody) {
        let prodHtml = ''; 
        productsDB.forEach((p) => {
            prodHtml += `<tr><td><b>${p.name}</b></td><td>${p.stock}</td><td>৳ ${p.buy}</td><td>৳ ${p.sell}</td><td><button class="btn btn-primary btn-small" onclick="editProduct('${p.name}')">Edit</button> <button class="btn btn-danger btn-small" onclick="deleteProduct('${p.name}')">Del</button></td></tr>`;
        }); 
        prodBody.innerHTML = prodHtml; 
    }
    
    const cusBody = document.getElementById('cus-list-body');
    if (cusBody) {
        let cusHtml = ''; 
        customersDB.forEach((c) => { 
            cusHtml += `<tr><td><b>${c.name}</b><br><small>${c.phone}</small></td><td>৳ ${c.due.toFixed(2)}</td><td><button class="btn btn-primary btn-small" onclick="editCustomer('${c.name}')">Edit</button> <button class="btn btn-danger btn-small" onclick="deleteCustomer('${c.name}')">Del</button></td></tr>`; 
        });
        cusBody.innerHTML = cusHtml; 
    } 
}

function populateDropdowns() {
    const cusList = document.getElementById('cus-dropdown-list'); 
    if (cusList) { 
        let cusHtml = ''; 
        customersDB.forEach(c => { 
            cusHtml += `<div class="item" onclick="selectCustomer('${c.name}', ${c.due})"><b>${c.name}</b> (Due: ৳${c.due})</div>`; 
        }); 
        cusList.innerHTML = cusHtml; 
    }
    const prodList = document.getElementById('prod-dropdown-list'); 
    if (prodList) { 
        let prodHtml = ''; 
        productsDB.forEach(p => { 
            prodHtml += `<div class="item" onclick="selectProduct('${p.name}', ${p.sell}, ${p.buy})"><b>${p.name}</b> - ৳${p.sell}</div>`; 
        }); 
        prodList.innerHTML = prodHtml; 
    }
}

function renderSalesHistory() { 
    const tbody = document.getElementById('sales-history-body'); 
    if (!tbody) return; 
    let html = ''; 
    salesHistoryDB.forEach(s => { 
        html += `<tr><td>${s.invoice}</td><td>${s.date.split(',')[0]}</td><td>${s.customer}</td><td>৳ ${s.total}</td><td>৳ ${s.paid}</td><td>৳ ${s.due}</td></tr>`; 
    }); 
    tbody.innerHTML = html || `<tr><td colspan="6" style="text-align:center;">কোনো সেলস ডাটা নেই!</td></tr>`; 
}

function switchDashboardView() { 
    let tSell = 0, tCost = 0, countBills = 0; 
    let now = new Date(); 
    
    salesHistoryDB.forEach(s => {
        let sTime = s.rawDate || new Date(s.date).getTime();
        if (new Date(sTime).toDateString() === now.toDateString()) { 
            tSell += s.total;
            countBills++; 
        }
    });

    expensesDB.forEach(exp => { 
        let ed = exp.rawDate ? new Date(exp.rawDate) : new Date(exp.date); 
        if (ed.toDateString() === now.toDateString()) { tCost += exp.amount; } 
    }); 

    let dts = document.getElementById('dash-today-sell'); if (dts) dts.innerText = `৳ ${tSell.toFixed(2)}`; 
    let dtc = document.getElementById('dash-today-cost'); if (dtc) dtc.innerText = `৳ ${tCost.toFixed(2)}`; 
    let dtb = document.getElementById('dash-today-bills'); if (dtb) dtb.innerText = `${countBills} টি`; 
}

function switchCostTab(type) { 
    currentCostTab = type; 
    updateCostUI(); 
}

function addExpense() { 
    const amount = parseFloat(document.getElementById('exp-amount').value) || 0; 
    if (amount === 0) return alert("টাকা দিন!"); 
    expensesDB.unshift({ id: Date.now(), type: currentCostTab, amount: amount, date: new Date().toLocaleString('en-US') }); 
    saveData(); updateCostUI(); switchDashboardView(); 
    document.getElementById('exp-amount').value = ''; 
}

function deleteExpense(id) { 
    expensesDB = expensesDB.filter(e => e.id !== id); saveData(); updateCostUI(); switchDashboardView(); 
}

function updateCostUI() { 
    const costList = document.getElementById('exp-list-body'); 
    if (!costList) return; 
    costList.innerHTML = ''; 
    expensesDB.filter(e => e.type === currentCostTab).forEach(e => { 
        costList.innerHTML += `<tr><td>Cost</td><td>৳ ${e.amount}</td><td><button class="btn btn-danger btn-small" onclick="deleteExpense(${e.id})">X</button></td></tr>`; 
    }); 
}

function switchPage(pageId) { 
    document.querySelectorAll('.page-section').forEach(p => { p.classList.add('hidden'); p.classList.remove('active'); }); 
    document.querySelectorAll('.nav-menu li').forEach(li => { li.classList.remove('active'); }); 
    const target = document.getElementById(pageId); 
    if (target) { target.classList.remove('hidden'); target.classList.add('active'); } 
    if (pageId === 'dashboard') switchDashboardView(); 
    if (pageId === 'profile') loadUserProfileData(); 
}

function updateTime() { 
    const t = document.getElementById('current-time'); 
    if (t) t.innerText = new Date().toLocaleString('en-US', { hour: '2-digit', minute: '2-digit' }); 
}

function checkNetworkStatus() { 
    const badge = document.getElementById('network-badge'); 
    if (!badge) return; 
    if (navigator.onLine) { badge.innerHTML = 'Online'; badge.style.background = '#10b981'; } 
    else { badge.innerHTML = 'Offline'; badge.style.background = '#ef4444'; } 
}
