"use strict";

// آدرس API
const API_URL = "/api/products";

// اطلاعات سکه‌ها
let coins = [];

// عناصر HTML
const coinCountCard = document.getElementById("coin-count-card");
const tableBody = document.getElementById("price-table-body");
const historyTableBody = document.getElementById("history-table-body");
const coinSelector = document.getElementById("coin-selector");
const chartCanvas = document.getElementById("coin-price-chart");

let coinPriceChart = null;
const searchInput = document.getElementById("search-input");
const emptyState = document.getElementById("empty-state");
const refreshButton = document.getElementById("refresh-button");

const updateTime = document.getElementById("update-time");
const summaryTime = document.getElementById("summary-time");
const fetchTime = document.getElementById("fetch-time");
const dataStatus = document.getElementById("data-status");
const coinCount = document.getElementById("coin-count");

const form = document.getElementById("contact-form");
const formNotice = document.getElementById("form-notice");

// قالب‌بندی اعداد فارسی
const persianNumber = new Intl.NumberFormat("fa-IR");

function formatNumber(number) {
    return persianNumber.format(number);
}

function formatToman(number) {
    return formatNumber(number) + " تومان";
}

function getCurrentTime() {
    return new Intl.DateTimeFormat("fa-IR", {
        hour: "2-digit",
        minute: "2-digit"
    }).format(new Date());
}

// نمایش قیمت در نوار بالای سایت
function updateMarketStrip() {
    const findCoin = (id) => coins.find(coin => coin.id === id);

    const emami = findCoin(1);
    const half = findCoin(3);
    const quarter = findCoin(4);

    document.getElementById("strip-emami").textContent =
        emami ? formatToman(emami.price) : "---";

    document.getElementById("strip-half").textContent =
        half ? formatToman(half.price) : "---";

    document.getElementById("strip-quarter").textContent =
        quarter ? formatToman(quarter.price) : "---";
}

// ساخت ردیف جدول
function createCoinRow(coin) {
    const row = document.createElement("tr");

    const coinCell = document.createElement("td");
    const coinInfo = document.createElement("div");
    coinInfo.className = "coin-info";

    const coinIcon = document.createElement("span");
    coinIcon.className = "table-coin-icon";
    coinIcon.textContent = "◈";

    const coinText = document.createElement("div");

    const coinName = document.createElement("strong");
    coinName.textContent = coin.name;

    const coinDescription = document.createElement("small");
    coinDescription.textContent = coin.description || "";

    coinText.appendChild(coinName);
    coinText.appendChild(coinDescription);

    coinInfo.appendChild(coinIcon);
    coinInfo.appendChild(coinText);
    coinCell.appendChild(coinInfo);

    const priceCell = document.createElement("td");
    priceCell.className = "price-value";
    priceCell.textContent = formatToman(coin.price);

    const changeCell = document.createElement("td");
    const changeText = document.createElement("span");
    changeText.className = "change-value change-neutral";
    changeText.textContent = "۰٪";
    changeCell.appendChild(changeText);

    const statusCell = document.createElement("td");
    const statusBadge = document.createElement("span");
    statusBadge.className = "status-badge";
    statusBadge.textContent = "دریافت از سرور";
    statusCell.appendChild(statusBadge);

    row.appendChild(coinCell);
    row.appendChild(priceCell);
    row.appendChild(changeCell);
    row.appendChild(statusCell);

    return row;
}

// نمایش محصولات
function renderCoins(searchTerm = "") {
    tableBody.replaceChildren();

    const normalizedSearch = searchTerm.trim().toLocaleLowerCase("fa-IR");

    const filteredCoins = coins.filter(coin => {
        return (
            coin.name.toLocaleLowerCase("fa-IR").includes(normalizedSearch) ||
            (coin.description || "").toLocaleLowerCase("fa-IR").includes(normalizedSearch)
        );
    });

    filteredCoins.forEach(coin => {
        tableBody.appendChild(createCoinRow(coin));
    });

    emptyState.hidden = filteredCoins.length !== 0;
}

// دریافت و نمایش تاریخچه قیمت‌ها
async function loadHistory() {

    if (!historyTableBody) return;

    try {
        const response = await fetch("/api/history", {
            cache: "no-store"
        });

        if (!response.ok) {
            throw new Error("History API request failed");
        }

        const result = await response.json();

        if (!result.success || !Array.isArray(result.history)) {
            throw new Error("Invalid history response");
        }

        historyTableBody.replaceChildren();

        if (result.history.length === 0) {
            const row = document.createElement("tr");
            const cell = document.createElement("td");

            cell.colSpan = 4;
            cell.textContent = "هنوز تاریخچه‌ای ثبت نشده است.";

            row.appendChild(cell);
            historyTableBody.appendChild(row);
            return;
        }

        result.history.forEach(item => {

            const row = document.createElement("tr");

            const nameCell = document.createElement("td");
            nameCell.textContent = item.name || "---";

            const priceCell = document.createElement("td");
            priceCell.textContent =
                formatToman(Number(item.price));

            const sourceCell = document.createElement("td");
            sourceCell.textContent = item.source || "---";

            const timeCell = document.createElement("td");

            const date = new Date(item.fetched_at);

            timeCell.textContent = Number.isNaN(date.getTime())
                ? "---"
                : date.toLocaleString("fa-IR");

            row.appendChild(nameCell);
            row.appendChild(priceCell);
            row.appendChild(sourceCell);
            row.appendChild(timeCell);

            historyTableBody.appendChild(row);
        });

    } catch (error) {

        console.error("History API Error:", error);

        historyTableBody.replaceChildren();

        const row = document.createElement("tr");
        const cell = document.createElement("td");

        cell.colSpan = 4;
        cell.textContent = "دریافت تاریخچه قیمت‌ها ناموفق بود.";

        row.appendChild(cell);
        historyTableBody.appendChild(row);
    }
}

async function loadCoinChart() {
    if (!coinSelector || !chartCanvas) return;

    try {
        const response = await fetch("/api/history");

        if (!response.ok) {
            throw new Error("خطا در دریافت تاریخچه");
        }

        const result = await response.json();

        if (!result.success || !Array.isArray(result.history)) {
            throw new Error("اطلاعات تاریخچه معتبر نیست");
        }

        const selectedSymbol = coinSelector.value;

        const chartData = result.history
            .filter(item => item.symbol === selectedSymbol)
            .filter(item => Number.isFinite(Number(item.price)))
            .sort((a, b) =>
                new Date(a.fetched_at) - new Date(b.fetched_at)
            );

        const labels = chartData.map(item =>
            new Date(item.fetched_at).toLocaleString("fa-IR")
        );

        const prices = chartData.map(item =>
            Number(item.price)
        );

        if (coinPriceChart) {
            coinPriceChart.destroy();
        }

        coinPriceChart = new Chart(chartCanvas, {
            type: "line",
            data: {
                labels: labels,
                datasets: [{
                    label: "قیمت به تومان",
                    data: prices,
                    borderColor: "#d4a017",
                    backgroundColor: "rgba(212, 160, 23, 0.15)",
                    borderWidth: 3,
                    tension: 0.3,
                    fill: true
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        display: true
                    }
                },
                scales: {
                    y: {
                        ticks: {
                            callback: value =>
                                Number(value).toLocaleString("fa-IR")
                        }
                    }
                }
            }
        });

        if (chartData.length === 0) {
            console.log("برای این سکه هنوز تاریخچه‌ای ثبت نشده است.");
        }

    } catch (error) {
        console.error("CHART ERROR:", error);
    }
}

// دریافت اطلاعات از بک‌اند
async function loadCoins() {
    refreshButton.disabled = true;
    const originalText = refreshButton.innerHTML;

    refreshButton.innerHTML = "<span>↻</span> در حال دریافت...";
    try {
        const response = await fetch(API_URL, {
            cache: "no-store"
        });

        if (!response.ok) {
            throw new Error("API request failed");
        }

        const result = await response.json();
        const fetchedAt = result.fetchedAt;
        if (!result.success || !Array.isArray(result.products)) {
            throw new Error("Invalid API response");
        }

        coins = result.products.map(product => ({
            id: Number(product.id),
            name: String(product.name),
            description: product.description || "",
            price: Number(product.price),
            unit: product.unit || "",
            change: 0,
            trend: "neutral"
        })).filter(coin =>
            Number.isFinite(coin.id) &&
            Number.isFinite(coin.price) &&
            coin.name
        );

        coinCount.textContent = formatNumber(coins.length);
        coinCountCard.hidden = false;

    dataStatus.textContent = "متصل به سرور";
updateTime.textContent =
    new Date(result.updatedAt).toLocaleString("fa-IR");

summaryTime.textContent =
    new Date(result.updatedAt).toLocaleString("fa-IR");

fetchTime.textContent =
    new Date(result.fetchedAt).toLocaleString("fa-IR");
    const lastUpdate = new Date(result.updatedAt).getTime();

const currentTime = Date.now();

const ageInMinutes =
    (currentTime - lastUpdate) / (1000 * 60);

if (ageInMinutes > 30) {

    dataStatus.textContent = "اطلاعات قدیمی است";

} else {

    dataStatus.textContent = "اطلاعات به‌روز است";

}
updateMarketStrip();
renderCoins(searchInput.value); 

} catch (error) {
    console.error("API Error:", error);

    dataStatus.textContent = "خطا در دریافت اطلاعات";
    updateTime.textContent = "دریافت ناموفق";
    summaryTime.textContent = "---";
    fetchTime.textContent = "---";

    // پاک کردن اطلاعات قبلی سکه‌ها
    coins = [];

    coinCount.textContent = "0";
    coinCountCard.hidden = true;

    // پاک کردن نوار قیمت‌ها با استفاده از تابع موجود
    updateMarketStrip();

    // پاک کردن جدول
    tableBody.replaceChildren();

    const row = document.createElement("tr");
    const cell = document.createElement("td");

    cell.colSpan = 4;
    cell.textContent =
        "در حال حاضر دریافت قیمت‌ها امکان‌پذیر نیست. لطفاً بعداً تلاش کنید.";

    cell.style.textAlign = "center";
    cell.style.padding = "25px";

    row.appendChild(cell);
    tableBody.appendChild(row);

    emptyState.hidden = true;

    } finally {
        refreshButton.disabled = false;
        refreshButton.innerHTML = originalText;
    }
}

// جست‌وجوی سکه‌ها
searchInput.addEventListener("input", function () {
    renderCoins(searchInput.value);
});

// دکمه به‌روزرسانی
refreshButton.addEventListener("click", loadCoins);

// منوی موبایل
const menuToggle = document.querySelector(".menu-toggle");
const navLinks = document.querySelector(".nav-links");

menuToggle.addEventListener("click", function () {
    const isOpen = navLinks.classList.toggle("active");

    menuToggle.setAttribute("aria-expanded", String(isOpen));
    menuToggle.setAttribute(
        "aria-label",
        isOpen ? "بستن منو" : "باز کردن منو"
    );
});

// بستن منو با کلیک روی لینک‌ها
navLinks.querySelectorAll("a").forEach(function (link) {
    link.addEventListener("click", function () {
        navLinks.classList.remove("active");
        menuToggle.setAttribute("aria-expanded", "false");
        menuToggle.setAttribute("aria-label", "باز کردن منو");
    });
});

// بستن منو با کلیک بیرون آن
document.addEventListener("click", function (event) {
    if (
        !navLinks.contains(event.target) &&
        !menuToggle.contains(event.target)
    ) {
        navLinks.classList.remove("active");
        menuToggle.setAttribute("aria-expanded", "false");
        menuToggle.setAttribute("aria-label", "باز کردن منو");
    }
});

// فرم تماس (فعلاً نمایشی)
form.addEventListener("submit", function (event) {
    event.preventDefault();

    if (!form.checkValidity()) {
        form.reportValidity();
        return;
    }

    formNotice.textContent =
        "فرم بررسی شد؛ برای ارسال واقعی پیام باید سرویس ارسال پیام متصل شود.";
});

// شروع سایت
document.addEventListener("DOMContentLoaded", function () {
    loadCoins();
    loadHistory();
    loadCoinChart();

    if (coinSelector) {
        coinSelector.addEventListener("change", function () {
            loadCoinChart();
        });
    }
    // به‌روزرسانی خودکار هر ۵ دقیقه
setInterval(async function () {
    await loadCoins();
    await loadHistory();
    await loadCoinChart();
}, 5 * 60 * 1000);
});