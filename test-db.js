const pool = require("./db");

async function testConnection() {
    try {
        const result = await pool.query("SELECT NOW()");
        console.log("اتصال به دیتابیس موفق بود!");
        console.log(result.rows[0]);
    } catch (error) {
        console.error("خطای اتصال:", error.message);
    } finally {
        await pool.end();
    }
}

testConnection();