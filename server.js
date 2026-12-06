
const express = require('express');
const path = require('path');
const pool = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

app.use((req, res, next) => {
    console.log('REQUEST:', req.method, req.url);
    next();
});

console.log('MY SERVER FILE IS RUNNING');

const MARKET_API_URL =
    'https://raw.githubusercontent.com/iran-market/iran-market.github.io/main/data/latest-toman.json';

// تست سرور
app.get('/test', (req, res) => {
    res.send('API TEST OK');
});

// وضعیت سرور
app.get('/api/status', (req, res) => {
    res.json({
        success: true,
        message: 'سرور طلا زرین با موفقیت فعال است',
        status: 'online'
    });
});

// تست اتصال دیتابیس
app.get('/api/db-test', async (req, res) => {
    try {
        const result = await pool.query('SELECT NOW()');

        res.json({
            success: true,
            message: 'اتصال به دیتابیس موفق است',
            databaseTime: result.rows[0].now
        });

    } catch (error) {
        console.error('DATABASE ERROR:', error.message);

        res.status(500).json({
            success: false,
            message: 'خطا در اتصال به دیتابیس'
        });
    }
});

// دریافت قیمت‌ها و ذخیره در PostgreSQL
app.get('/api/products', async (req, res) => {
    let client;

    try {
        const response = await fetch(MARKET_API_URL, {
            cache: 'no-store'
        });

        if (!response.ok) {
            throw new Error('خطا در دریافت اطلاعات بازار');
        }

        const payload = await response.json();

        const coins = payload?.data?.categories?.coin;

        if (!Array.isArray(coins)) {
            throw new Error('ساختار اطلاعات دریافتی معتبر نیست');
        }

        const requiredCoins = [
            { symbol: 'COIN_EMAMI_IRR' },
            { symbol: 'COIN_BAHAR_IRR' },
            { symbol: 'COIN_HALF_IRR' },
            { symbol: 'COIN_QUARTER_IRR' }
        ];

        const products = requiredCoins.map(required => {
            const item = coins.find(
                coin => coin.symbol === required.symbol
            );

            if (
                !item ||
                item.stale === true ||
                item.currency !== 'IRT' ||
                !Number.isFinite(Number(item.price)) ||
                Number(item.price) <= 0
            ) {
                throw new Error(
                    'قیمت معتبر موجود نیست: ' + required.symbol
                );
            }

            return {
                symbol: required.symbol,
                name: item.name_fa || required.symbol,
                description: item.name_en || null,
                price: Number(item.price),
                unit: 'عدد'
            };
        });

        const fetchedAt = new Date();
        const marketUpdatedAt = payload?.data?.generated_at
            ? new Date(payload.data.generated_at)
            : null;

        const validMarketDate =
            marketUpdatedAt &&
            !Number.isNaN(marketUpdatedAt.getTime())
                ? marketUpdatedAt
                : null;

        // شروع تراکنش دیتابیس
        client = await pool.connect();

        console.log('QUERY TYPE:', typeof client.query);
console.log('CLIENT TYPE:', typeof client);
console.log('PG VERSION:', require('pg/package.json').version);

        await client.query('BEGIN');

        const savedProducts = [];

        for (const product of products) {

            // پیدا کردن محصول موجود
            const existing = await client.query(
                `SELECT id FROM products
                 WHERE symbol = $1`,
                [product.symbol]
            );

            let productId;

            if (existing.rows.length > 0) {

                productId = existing.rows[0].id;

                // به‌روزرسانی مشخصات محصول
                await client.query(
                    `UPDATE products
                     SET name = $1,
                         description = $2,
                         unit = $3,
                         is_active = TRUE
                     WHERE id = $4`,
                    [
                        product.name,
                        product.description,
                        product.unit,
                        productId
                    ]
                );

            } else {

                // ثبت محصول جدید
                const inserted = await client.query(
                    `INSERT INTO products
                     (symbol, name, description, unit, is_active)
                     VALUES ($1, $2, $3, $4, TRUE)
                     RETURNING id`,
                    [
                        product.symbol,
                        product.name,
                        product.description,
                        product.unit
                    ]
                );

                productId = inserted.rows[0].id;
            }

            // ذخیره تاریخچه قیمت
          // ذخیره تاریخچه قیمت بدون ثبت رکورد تکراری
await client.query(
    `INSERT INTO price_history
     (
         product_id,
         price,
         currency,
         source,
         market_updated_at,
         fetched_at
     )
     SELECT
         $1::integer,
         $2::numeric,
         $3::varchar,
         $4::varchar,
         $5::timestamptz,
         $6::timestamptz
     WHERE NOT EXISTS (
         SELECT 1
         FROM price_history
         WHERE product_id = $1::integer
           AND price = $2::numeric
           AND currency = $3::varchar
           AND source = $4::varchar
           AND market_updated_at IS NOT DISTINCT FROM $5::timestamptz
     )`,
    [
        productId,
        product.price,
        'IRT',
        'Iran Market Data',
        validMarketDate,
        fetchedAt
    ]
);

// اضافه کردن محصول به لیست پاسخ API
savedProducts.push({
    ...product,
    id: productId
});

        }
        // تأیید ذخیره تمام اطلاعات
        await client.query('COMMIT');

        res.json({
            success: true,
            message: 'قیمت‌ها با موفقیت دریافت و ذخیره شدند',
            source: 'Iran Market Data',
            updatedAt: validMarketDate,
            fetchedAt: fetchedAt,
            savedCount: savedProducts.length,
            products: savedProducts
        });

    } 
      catch (error) {

        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rollbackError) {
                console.error('ROLLBACK ERROR:', rollbackError.message);
            }
        }

        console.error('MARKET API ERROR:', error.message);

        res.status(502).json({
            success: false,
            message: 'دریافت یا ذخیره قیمت‌ها با خطا مواجه شد'
        });

    } finally {
        if (client) {
            client.release();
        }
    }
});

// مشاهده تاریخچه قیمت‌ها
app.get('/api/history', async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT
                p.name,
                p.symbol,
                h.price,
                h.currency,
                h.source,
                h.market_updated_at,
                h.fetched_at
             FROM price_history h
             JOIN products p ON p.id = h.product_id
             ORDER BY h.fetched_at DESC
             LIMIT 100`
        );

        res.json({
            success: true,
            count: result.rows.length,
            history: result.rows
        });

    } catch (error) {
        console.error('HISTORY ERROR:', error.message);

        res.status(500).json({
            success: false,
            message: 'خطا در دریافت تاریخچه قیمت‌ها'
        });
    }
});

// فایل‌های سایت
app.use(express.static(path.join(__dirname, 'public')));

// صفحه اصلی
app.get('/', (req, res) => {
    res.sendFile(
        path.join(__dirname, 'public', 'index.html')
    );
});

// اجرای سرور
app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});

