import os
import json
import sqlite3
import re
import hashlib
import secrets
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlparse, parse_qs
from datetime import datetime, timedelta
import random

DB_FILE = 'database.db'
ADMIN_PASSWORD_KEY = 'admin_password'
ADMIN_COOKIE_NAME = 'admin_auth'
ADMIN_SESSION_LIFETIME = 60 * 60  # 1 hour
ADMIN_PASSWORD_ITERATIONS = 200_000
LOGIN_MAX_ATTEMPTS = 5
LOGIN_WINDOW_SECONDS = 15 * 60
LOGIN_BLOCK_SECONDS = 15 * 60

def get_db():
    conn = sqlite3.connect(DB_FILE, timeout=30)
    conn.row_factory = sqlite3.Row
    conn.execute('PRAGMA busy_timeout = 30000')
    return conn

def init_db():
    retries = 8
    backoff = 0.5
    conn = None

    while True:
        try:
            conn = get_db()
            cursor = conn.cursor()

            # Create tables
            cursor.execute('''
                CREATE TABLE IF NOT EXISTS games (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    logo TEXT NOT NULL,
                    category TEXT NOT NULL,
                    id_placeholder TEXT NOT NULL,
                    zone_placeholder TEXT NOT NULL
                )
            ''')
            cursor.execute('''
                CREATE TABLE IF NOT EXISTS nominals (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    game_id TEXT NOT NULL,
                    name TEXT NOT NULL,
                    price INTEGER NOT NULL,
                    original_price INTEGER NOT NULL,
                    FOREIGN KEY (game_id) REFERENCES games (id)
                )
            ''')
            cursor.execute('''
                CREATE TABLE IF NOT EXISTS coupons (
                    code TEXT PRIMARY KEY,
                    discount_type TEXT NOT NULL,
                    discount_value INTEGER NOT NULL,
                    min_price INTEGER NOT NULL,
                    is_active INTEGER NOT NULL
                )
            ''')
            cursor.execute('''
                CREATE TABLE IF NOT EXISTS transactions (
                    invoice_id TEXT PRIMARY KEY,
                    game_id TEXT NOT NULL,
                    game_name TEXT NOT NULL,
                    user_id TEXT NOT NULL,
                    zone_id TEXT NOT NULL,
                    item_name TEXT NOT NULL,
                    price INTEGER NOT NULL,
                    payment_method TEXT NOT NULL,
                    whatsapp TEXT NOT NULL,
                    status TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    coupon_code TEXT,
                    discount_amount INTEGER DEFAULT 0
                )
            ''')
            cursor.execute('''
                CREATE TABLE IF NOT EXISTS settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                )
            ''')
            cursor.execute('''
                CREATE TABLE IF NOT EXISTS admin_sessions (
                    session_token TEXT PRIMARY KEY,
                    expires_at TEXT NOT NULL,
                    csrf_token TEXT
                )
            ''')
            cursor.execute('''
                CREATE TABLE IF NOT EXISTS login_attempts (
                    ip_address TEXT PRIMARY KEY,
                    attempts INTEGER NOT NULL,
                    first_attempt_at TEXT NOT NULL,
                    blocked_until TEXT
                )
            ''')

            # Ensure schema compatibility for older databases
            cursor.execute("PRAGMA table_info(admin_sessions)")
            columns = [row[1] for row in cursor.fetchall()]
            if 'csrf_token' not in columns:
                cursor.execute('ALTER TABLE admin_sessions ADD COLUMN csrf_token TEXT')

            # Ensure admin password exists even if the database was created before this seed logic
            cursor.execute("SELECT value FROM settings WHERE key = ?", (ADMIN_PASSWORD_KEY,))
            if cursor.fetchone() is None:
                default_password_hash = hash_password('admin123')
                cursor.execute("INSERT INTO settings (key, value) VALUES (?, ?)", (ADMIN_PASSWORD_KEY, default_password_hash))
            
            # Check if games table is empty to seed
            cursor.execute("SELECT COUNT(*) FROM games")
            if cursor.fetchone()[0] == 0:
                games_data = [
                    ('mobile_legends', 'Mobile Legends: Bang Bang', 'mlbb', 'MOBA', 'Masukkan User ID', 'Masukkan Zone ID'),
                    ('free_fire', 'Free Fire', 'ff', 'Battle Royale', 'Masukkan Player ID', ''),
                    ('pubg_mobile', 'PUBG Mobile', 'pubgm', 'Battle Royale', 'Masukkan Character ID', ''),
                    ('genshin_impact', 'Genshin Impact', 'genshin', 'RPG', 'Masukkan UID', 'Pilih Server'),
                    ('valorant', 'Valorant', 'valorant', 'FPS', 'Masukkan Riot ID (e.g. Username)', 'Masukkan Tagline (e.g. 1234)')
                ]
                cursor.executemany("INSERT INTO games VALUES (?, ?, ?, ?, ?, ?)", games_data)
                
                # Nominals seeding
                nominals_data = [
                    # MLBB
                    ('mobile_legends', '86 Diamonds', 20000, 25000),
                    ('mobile_legends', '172 Diamonds', 40000, 50000),
                    ('mobile_legends', '257 Diamonds', 60000, 75000),
                    ('mobile_legends', '706 Diamonds', 160000, 200000),
                    ('mobile_legends', '1412 Diamonds', 315000, 400000),
                    # FF
                    ('free_fire', '70 Diamonds', 10000, 12000),
                    ('free_fire', '140 Diamonds', 20000, 25000),
                    ('free_fire', '355 Diamonds', 50000, 60000),
                    ('free_fire', '720 Diamonds', 100000, 120000),
                    ('free_fire', '1440 Diamonds', 195000, 240000),
                    # PUBGM
                    ('pubg_mobile', '60 UC', 15000, 18000),
                    ('pubg_mobile', '325 UC', 75000, 90000),
                    ('pubg_mobile', '660 UC', 150000, 180000),
                    ('pubg_mobile', '1800 UC', 380000, 450000),
                    # Genshin
                    ('genshin_impact', '60 Genesis Crystals', 16000, 20000),
                    ('genshin_impact', '300 Genesis Crystals', 79000, 99000),
                    ('genshin_impact', 'Blessing of the Welkin Moon', 79000, 99000),
                    ('genshin_impact', '980 Genesis Crystals', 249000, 299000),
                    # Valorant
                    ('valorant', '475 Valorant Points', 50000, 60000),
                    ('valorant', '1000 Valorant Points', 100000, 120000),
                    ('valorant', '2050 Valorant Points', 200000, 240000),
                    ('valorant', '5350 Valorant Points', 500000, 600000)
                ]
                cursor.executemany("INSERT INTO nominals (game_id, name, price, original_price) VALUES (?, ?, ?, ?)", nominals_data)
                
                # Seed Coupons
                coupons_data = [
                    ('KIOSNEW', 'percentage', 10, 20000, 1),
                    ('HEMAT5K', 'fixed', 5000, 40000, 1)
                ]
                cursor.executemany("INSERT INTO coupons VALUES (?, ?, ?, ?, ?)", coupons_data)

                # Seed default admin password (admin123) if belum ada
                default_password_hash = hash_password('admin123')
                cursor.execute("SELECT value FROM settings WHERE key = ?", (ADMIN_PASSWORD_KEY,))
                if cursor.fetchone() is None:
                    cursor.execute("INSERT INTO settings (key, value) VALUES (?, ?)", (ADMIN_PASSWORD_KEY, default_password_hash))
                
                conn.commit()
                print("Database initialized and seeded successfully.")

            conn.close()
            break
        except sqlite3.OperationalError as err:
            if conn:
                conn.close()
            if 'database is locked' in str(err).lower() and retries > 0:
                retries -= 1
                time.sleep(backoff)
                backoff *= 2
                continue
            raise

def hash_password(password, salt=None, iterations=ADMIN_PASSWORD_ITERATIONS):
    if salt is None:
        salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac('sha256', password.encode('utf-8'), salt.encode('utf-8'), iterations)
    return f'pbkdf2_sha256${iterations}${salt}${digest.hex()}'

def verify_password(password, stored_hash):
    if stored_hash.startswith('pbkdf2_sha256$'):
        try:
            _, iterations, salt, key = stored_hash.split('$')
            test_key = hashlib.pbkdf2_hmac('sha256', password.encode('utf-8'), salt.encode('utf-8'), int(iterations)).hex()
            return secrets.compare_digest(test_key, key)
        except Exception:
            return False
    # fallback for old sha256-only hashes
    return secrets.compare_digest(hashlib.sha256(password.encode('utf-8')).hexdigest(), stored_hash)

def get_admin_password_hash():
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT value FROM settings WHERE key = ?", (ADMIN_PASSWORD_KEY,))
    row = cursor.fetchone()
    conn.close()
    return row['value'] if row else None

def set_admin_password_hash(new_hash):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", (ADMIN_PASSWORD_KEY, new_hash))
    conn.commit()
    conn.close()

def clean_expired_sessions():
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM admin_sessions WHERE expires_at <= ?", (datetime.now().isoformat(),))
    conn.commit()
    conn.close()

def get_admin_session(headers):
    cookie_header = headers.get('Cookie', '')
    cookies = {}
    for pair in cookie_header.split(';'):
        if '=' in pair:
            name, value = pair.strip().split('=', 1)
            cookies[name] = value
    session_token = cookies.get(ADMIN_COOKIE_NAME)
    if not session_token:
        return None

    clean_expired_sessions()
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM admin_sessions WHERE session_token = ? AND expires_at > ?", (session_token, datetime.now().isoformat()))
    row = cursor.fetchone()
    conn.close()
    return dict(row) if row else None

def is_admin_authenticated(headers):
    return get_admin_session(headers) is not None

def get_request_ip(headers, client_address):
    ip = client_address[0]
    if ip.startswith('::ffff:'):
        ip = ip.split(':')[-1]
    return ip

def is_ip_blocked(ip_address):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT attempts, first_attempt_at, blocked_until FROM login_attempts WHERE ip_address = ?", (ip_address,))
    row = cursor.fetchone()
    if not row:
        conn.close()
        return False

    attempts, first_attempt_at, blocked_until = row['attempts'], row['first_attempt_at'], row['blocked_until']
    now = datetime.now()
    if blocked_until:
        blocked_until_dt = datetime.fromisoformat(blocked_until)
        if now < blocked_until_dt:
            conn.close()
            return True
        cursor.execute("DELETE FROM login_attempts WHERE ip_address = ?", (ip_address,))
        conn.commit()
        conn.close()
        return False

    first_attempt_dt = datetime.fromisoformat(first_attempt_at)
    if (now - first_attempt_dt).total_seconds() > LOGIN_WINDOW_SECONDS:
        cursor.execute("DELETE FROM login_attempts WHERE ip_address = ?", (ip_address,))
        conn.commit()
        conn.close()
        return False

    conn.close()
    return False

def record_login_attempt(ip_address, successful=False):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT attempts, first_attempt_at FROM login_attempts WHERE ip_address = ?", (ip_address,))
    row = cursor.fetchone()
    now = datetime.now().isoformat()

    if successful:
        if row:
            cursor.execute("DELETE FROM login_attempts WHERE ip_address = ?", (ip_address,))
            conn.commit()
        conn.close()
        return

    if not row:
        cursor.execute("INSERT INTO login_attempts (ip_address, attempts, first_attempt_at, blocked_until) VALUES (?, ?, ?, NULL)", (ip_address, 1, now))
        conn.commit()
        conn.close()
        return

    attempts, first_attempt_at = row['attempts'], row['first_attempt_at']
    first_attempt_dt = datetime.fromisoformat(first_attempt_at)
    if (datetime.now() - first_attempt_dt).total_seconds() > LOGIN_WINDOW_SECONDS:
        cursor.execute("UPDATE login_attempts SET attempts = 1, first_attempt_at = ?, blocked_until = NULL WHERE ip_address = ?", (now, ip_address))
        conn.commit()
        conn.close()
        return

    attempts += 1
    blocked_until = None
    if attempts >= LOGIN_MAX_ATTEMPTS:
        blocked_until = (datetime.now() + timedelta(seconds=LOGIN_BLOCK_SECONDS)).isoformat()
    cursor.execute("UPDATE login_attempts SET attempts = ?, blocked_until = ? WHERE ip_address = ?", (attempts, blocked_until, ip_address))
    conn.commit()
    conn.close()

def verify_csrf_token(headers, body):
    session = get_admin_session(headers)
    if not session:
        return False
    token = body.get('csrf_token') or headers.get('X-CSRF-Token')
    if not token:
        return False
    return secrets.compare_digest(token, session.get('csrf_token', ''))

class GameTopupHTTPRequestHandler(BaseHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('X-XSS-Protection', '1; mode=block')
        self.send_header('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline';")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()

    def do_GET(self):
        parsed_path = urlparse(self.path)
        path = parsed_path.path

        if path == '/admin.html' and not is_admin_authenticated(self.headers):
            self.send_response(302)
            self.send_header('Location', '/admin-login.html')
            self.end_headers()
            return

        if path == '/admin-login.html' and is_admin_authenticated(self.headers):
            self.send_response(302)
            self.send_header('Location', '/admin.html')
            self.end_headers()
            return

        if path.startswith('/api/admin') and path != '/api/admin/login' and not is_admin_authenticated(self.headers):
            self.send_json_response({'error': 'Unauthorized'}, status_code=401)
            return

        # API: GET /api/games
        if path == '/api/games':
            self.send_json_response(self.handle_get_games())
            return
            
        # API: GET /api/games/<game_id>/nominals
        ml = re.match(r'^/api/games/([^/]+)/nominals$', path)
        if ml:
            game_id = ml.group(1)
            self.send_json_response(self.handle_get_nominals(game_id))
            return
            
        # API: GET /api/status/<invoice_id>
        ml = re.match(r'^/api/status/([^/]+)$', path)
        if ml:
            invoice_id = ml.group(1)
            self.send_json_response(self.handle_get_status(invoice_id))
            return
            
        # API: GET /api/admin/transactions
        if path == '/api/admin/transactions':
            self.send_json_response(self.handle_get_transactions())
            return

        # API: GET /api/admin/stats
        if path == '/api/admin/stats':
            self.send_json_response(self.handle_get_stats())
            return

        # API: GET /api/admin/nominals
        if path == '/api/admin/nominals':
            self.send_json_response(self.handle_get_nominals_admin())
            return

        # API: GET /api/admin/session
        if path == '/api/admin/session':
            session = get_admin_session(self.headers)
            if session:
                self.send_json_response({'csrf_token': session.get('csrf_token', '')})
            else:
                self.send_json_response({'error': 'Unauthorized'}, status_code=401)
            return

        # Fallback to static file serving
        self.serve_static_file(path)

    def do_POST(self):
        parsed_path = urlparse(self.path)
        path = parsed_path.path

        # Read body
        content_length = int(self.headers.get('Content-Length', 0))
        post_data = self.rfile.read(content_length).decode('utf-8')
        try:
            body = json.loads(post_data) if post_data else {}
        except json.JSONDecodeError:
            self.send_error_response(400, "Invalid JSON data")
            return

        if path.startswith('/api/admin') and path != '/api/admin/login':
            if not is_admin_authenticated(self.headers):
                self.send_json_response({'error': 'Unauthorized'}, status_code=401)
                return
            if path != '/api/admin/session' and not verify_csrf_token(self.headers, body):
                self.send_json_response({'error': 'Invalid CSRF token'}, status_code=403)
                return
        
        # API: POST /api/admin/login
        if path == '/api/admin/login':
            self.handle_admin_login(body)
            return

        # API: POST /api/admin/logout
        if path == '/api/admin/logout':
            self.handle_admin_logout()
            return

        # API: POST /api/admin/password
        if path == '/api/admin/password':
            self.send_json_response(self.handle_change_admin_password(body))
            return

        # API: POST /api/coupon/validate
        if path == '/api/coupon/validate':
            self.send_json_response(self.handle_validate_coupon(body))
            return

        # API: POST /api/topup
        if path == '/api/topup':
            self.send_json_response(self.handle_post_topup(body))
            return

        # API: POST /api/admin/transactions/<invoice_id>/status
        ml = re.match(r'^/api/admin/transactions/([^/]+)/status$', path)
        if ml:
            invoice_id = ml.group(1)
            self.send_json_response(self.handle_post_status(invoice_id, body))
            return

        # API: POST /api/admin/nominals/<nominal_id>
        ml = re.match(r'^/api/admin/nominals/([^/]+)$', path)
        if ml:
            nominal_id = ml.group(1)
            self.send_json_response(self.handle_update_nominal(nominal_id, body))
            return

        self.send_error_response(404, "Endpoint not found")

    def handle_get_games(self):
        try:
            conn = get_db()
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM games")
            rows = cursor.fetchall()
            games = [dict(row) for row in rows]
            conn.close()
            return games
        except Exception as e:
            return {"error": str(e)}

    def handle_get_nominals(self, game_id):
        try:
            conn = get_db()
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM nominals WHERE game_id = ?", (game_id,))
            rows = cursor.fetchall()
            nominals = [dict(row) for row in rows]
            conn.close()
            return nominals
        except Exception as e:
            return {"error": str(e)}

    def handle_get_status(self, invoice_id):
        try:
            conn = get_db()
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM transactions WHERE invoice_id = ?", (invoice_id,))
            row = cursor.fetchone()
            conn.close()
            if row:
                return dict(row)
            else:
                return {"error": "Invoice not found"}
        except Exception as e:
            return {"error": str(e)}

    def handle_get_transactions(self):
        try:
            conn = get_db()
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM transactions ORDER BY datetime(created_at) DESC")
            rows = cursor.fetchall()
            transactions = [dict(row) for row in rows]
            conn.close()
            return transactions
        except Exception as e:
            return {"error": str(e)}

    def handle_get_stats(self):
        try:
            conn = get_db()
            cursor = conn.cursor()
            
            # Total revenue (Success)
            cursor.execute("SELECT SUM(price) FROM transactions WHERE status = 'Success'")
            total_revenue = cursor.fetchone()[0] or 0
            
            # Counts by status
            cursor.execute("SELECT COUNT(*) FROM transactions WHERE status = 'Success'")
            success_count = cursor.fetchone()[0] or 0
            
            cursor.execute("SELECT COUNT(*) FROM transactions WHERE status = 'Pending'")
            pending_count = cursor.fetchone()[0] or 0
            
            cursor.execute("SELECT COUNT(*) FROM transactions WHERE status = 'Failed'")
            failed_count = cursor.fetchone()[0] or 0
            
            # Revenue by game (Group by game_name)
            cursor.execute("""
                SELECT game_name, SUM(price) as revenue, COUNT(*) as count 
                FROM transactions 
                WHERE status = 'Success' 
                GROUP BY game_name
            """)
            game_stats = [dict(row) for row in cursor.fetchall()]
            
            conn.close()
            return {
                "total_revenue": total_revenue,
                "success_count": success_count,
                "pending_count": pending_count,
                "failed_count": failed_count,
                "game_stats": game_stats
            }
        except Exception as e:
            return {"error": str(e)}

    def handle_get_nominals_admin(self):
        try:
            conn = get_db()
            cursor = conn.cursor()
            cursor.execute("SELECT n.*, g.name as game_name FROM nominals n JOIN games g ON n.game_id = g.id ORDER BY g.name, n.id")
            rows = cursor.fetchall()
            nominals = [dict(row) for row in rows]
            conn.close()
            return nominals
        except Exception as e:
            return {"error": str(e)}

    def handle_update_nominal(self, nominal_id, body):
        try:
            price = body.get('price')
            original_price = body.get('original_price')

            if price is None or original_price is None:
                return {"error": "Harga dan harga asli harus diisi"}

            price = int(price)
            original_price = int(original_price)
            if price < 0 or original_price < 0:
                return {"error": "Nilai harga tidak boleh negatif"}

            conn = get_db()
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM nominals WHERE id = ?", (nominal_id,))
            if not cursor.fetchone():
                conn.close()
                return {"error": "Nominal item tidak ditemukan"}

            cursor.execute(
                "UPDATE nominals SET price = ?, original_price = ? WHERE id = ?",
                (price, original_price, nominal_id)
            )
            conn.commit()
            cursor.execute("SELECT n.*, g.name as game_name FROM nominals n JOIN games g ON n.game_id = g.id WHERE n.id = ?", (nominal_id,))
            row = cursor.fetchone()
            conn.close()
            return dict(row) if row else {"error": "Nominal item tidak ditemukan setelah pembaruan"}
        except Exception as e:
            return {"error": str(e)}

    def handle_validate_coupon(self, body):
        code = body.get('code', '').strip().upper()
        price = body.get('price', 0)

        if not code:
            return {"error": "Kode kupon harus diisi"}

        try:
            conn = get_db()
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM coupons WHERE code = ? AND is_active = 1", (code,))
            coupon = cursor.fetchone()
            conn.close()

            if not coupon:
                return {"error": "Kupon tidak valid atau sudah kedaluwarsa"}

            min_price = coupon['min_price']
            if price < min_price:
                return {"error": f"Minimum transaksi untuk kupon ini adalah Rp {min_price:,}"}

            discount_value = coupon['discount_value']
            discount_type = coupon['discount_type']
            discount_amount = 0

            if discount_type == 'percentage':
                discount_amount = int(price * discount_value / 100)
            elif discount_type == 'fixed':
                discount_amount = discount_value

            # Limit discount
            discount_amount = min(discount_amount, price)

            return {
                "valid": True,
                "code": code,
                "discount_type": discount_type,
                "discount_value": discount_value,
                "discount_amount": discount_amount
            }
        except Exception as e:
            return {"error": str(e)}

    def handle_post_topup(self, body):
        game_id = body.get('game_id')
        user_id = body.get('user_id')
        zone_id = body.get('zone_id', '')
        item_id = body.get('item_id')
        payment_method = body.get('payment_method')
        whatsapp = body.get('whatsapp')
        coupon_code = body.get('coupon_code', '').strip().upper()

        if not (game_id and user_id and item_id and payment_method and whatsapp):
            return {"error": "Missing required fields"}

        try:
            conn = get_db()
            cursor = conn.cursor()

            # Fetch game details
            cursor.execute("SELECT name FROM games WHERE id = ?", (game_id,))
            game_row = cursor.fetchone()
            if not game_row:
                conn.close()
                return {"error": "Game not found"}
            game_name = game_row['name']

            # Fetch item details
            cursor.execute("SELECT name, price FROM nominals WHERE id = ?", (item_id,))
            item_row = cursor.fetchone()
            if not item_row:
                conn.close()
                return {"error": "Nominal item not found"}
            item_name = item_row['name']
            nominal_price = item_row['price']

            # Process coupon if provided
            discount_amount = 0
            actual_coupon_code = None
            if coupon_code:
                cursor.execute("SELECT * FROM coupons WHERE code = ? AND is_active = 1", (coupon_code,))
                coupon = cursor.fetchone()
                if coupon:
                    min_price = coupon['min_price']
                    if nominal_price >= min_price:
                        actual_coupon_code = coupon['code']
                        discount_value = coupon['discount_value']
                        discount_type = coupon['discount_type']
                        if discount_type == 'percentage':
                            discount_amount = int(nominal_price * discount_value / 100)
                        elif discount_type == 'fixed':
                            discount_amount = discount_value
                        discount_amount = min(discount_amount, nominal_price)

            final_price = nominal_price - discount_amount

            # Generate invoice ID
            date_str = datetime.now().strftime("%Y%m%d")
            rand_num = random.randint(1000, 9999)
            invoice_id = f"INV-{date_str}-{rand_num}"
            created_at = datetime.now().isoformat()

            # Insert transaction
            cursor.execute("""
                INSERT INTO transactions (invoice_id, game_id, game_name, user_id, zone_id, item_name, price, payment_method, whatsapp, status, created_at, coupon_code, discount_amount)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (invoice_id, game_id, game_name, user_id, zone_id, item_name, final_price, payment_method, whatsapp, 'Pending', created_at, actual_coupon_code, discount_amount))
            
            conn.commit()
            conn.close()

            return {
                "invoice_id": invoice_id,
                "game_id": game_id,
                "game_name": game_name,
                "user_id": user_id,
                "zone_id": zone_id,
                "item_name": item_name,
                "price": final_price,
                "payment_method": payment_method,
                "whatsapp": whatsapp,
                "status": "Pending",
                "created_at": created_at,
                "coupon_code": actual_coupon_code,
                "discount_amount": discount_amount
            }
        except Exception as e:
            return {"error": f"Database insertion failed: {str(e)}"}

    def handle_post_status(self, invoice_id, body):
        status = body.get('status')
        if status not in ['Success', 'Failed', 'Pending']:
            return {"error": "Invalid status"}

        try:
            conn = get_db()
            cursor = conn.cursor()
            cursor.execute("UPDATE transactions SET status = ? WHERE invoice_id = ?", (status, invoice_id))
            conn.commit()

            # Fetch updated row
            cursor.execute("SELECT * FROM transactions WHERE invoice_id = ?", (invoice_id,))
            row = cursor.fetchone()
            conn.close()

            if row:
                return dict(row)
            else:
                return {"error": "Invoice not found"}
        except Exception as e:
            return {"error": str(e)}

    def serve_static_file(self, path):
        if path == '/' or path == '':
            path = '/index.html'

        # Ensure path is within public folder (prevent directory traversal)
        safe_path = os.path.normpath(path).lstrip('\\/')
        if safe_path.startswith('..') or os.path.isabs(safe_path):
            self.send_error_response(403, "Forbidden")
            return

        file_path = os.path.join('public', safe_path)

        if not os.path.exists(file_path) or os.path.isdir(file_path):
            self.send_error_response(404, "File not found")
            return

        # Determine MIME type
        content_type = 'text/plain'
        if file_path.endswith('.html'):
            content_type = 'text/html'
        elif file_path.endswith('.css'):
            content_type = 'text/css'
        elif file_path.endswith('.js'):
            content_type = 'application/javascript'
        elif file_path.endswith('.json'):
            content_type = 'application/json'
        elif file_path.endswith('.png'):
            content_type = 'image/png'
        elif file_path.endswith('.jpg') or file_path.endswith('.jpeg'):
            content_type = 'image/jpeg'
        elif file_path.endswith('.svg'):
            content_type = 'image/svg+xml'
        elif file_path.endswith('.ico'):
            content_type = 'image/x-icon'

        try:
            with open(file_path, 'rb') as f:
                content = f.read()
            self.send_response(200)
            self.send_header('Content-Type', content_type)
            self.send_header('Content-Length', str(len(content)))
            self.end_headers()
            self.wfile.write(content)
        except Exception as e:
            self.send_error_response(500, f"Internal Server Error: {str(e)}")

    def send_json_response(self, data, status_code=200, extra_headers=None):
        content = json.dumps(data).encode('utf-8')
        self.send_response(status_code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(content)))
        if extra_headers:
            for name, value in extra_headers.items():
                self.send_header(name, value)
        self.end_headers()
        self.wfile.write(content)

    def handle_admin_login(self, body):
        password = body.get('password', '')
        request_ip = get_request_ip(self.headers, self.client_address)
        if is_ip_blocked(request_ip):
            self.send_json_response({'error': 'Terlalu banyak percobaan login. Coba lagi nanti.'}, status_code=429)
            return

        password_hash = get_admin_password_hash()
        if password_hash and verify_password(password, password_hash):
            record_login_attempt(request_ip, successful=True)
            session_token = secrets.token_urlsafe(32)
            csrf_token = secrets.token_urlsafe(32)
            expires_at = (datetime.now() + timedelta(seconds=ADMIN_SESSION_LIFETIME)).isoformat()
            conn = get_db()
            cursor = conn.cursor()
            cursor.execute("INSERT OR REPLACE INTO admin_sessions (session_token, expires_at, csrf_token) VALUES (?, ?, ?)", (session_token, expires_at, csrf_token))
            conn.commit()
            conn.close()
            self.send_json_response(
                {'success': True},
                extra_headers={
                    'Set-Cookie': f'{ADMIN_COOKIE_NAME}={session_token}; Path=/; HttpOnly; SameSite=Strict'
                }
            )
        else:
            record_login_attempt(request_ip, successful=False)
            self.send_json_response({'error': 'Password salah'}, status_code=401)

    def handle_admin_logout(self):
        cookie_header = self.headers.get('Cookie', '')
        cookies = {}
        for pair in cookie_header.split(';'):
            if '=' in pair:
                name, value = pair.strip().split('=', 1)
                cookies[name] = value
        session_token = cookies.get(ADMIN_COOKIE_NAME)
        if session_token:
            conn = get_db()
            cursor = conn.cursor()
            cursor.execute('DELETE FROM admin_sessions WHERE session_token = ?', (session_token,))
            conn.commit()
            conn.close()
        self.send_json_response(
            {'success': True},
            extra_headers={
                'Set-Cookie': f'{ADMIN_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax'
            }
        )

    def handle_change_admin_password(self, body):
        current_password = body.get('current_password', '')
        new_password = body.get('new_password', '')
        confirm_password = body.get('confirm_password', '')

        if not current_password or not new_password or not confirm_password:
            return {'error': 'Semua field password harus diisi.'}

        if new_password != confirm_password:
            return {'error': 'Password baru dan konfirmasi tidak cocok.'}

        password_hash = get_admin_password_hash()
        if not password_hash or not verify_password(current_password, password_hash):
            return {'error': 'Password lama salah.'}

        if len(new_password) < 6:
            return {'error': 'Password baru harus minimal 6 karakter.'}

        new_hash = hash_password(new_password)
        set_admin_password_hash(new_hash)
        conn = get_db()
        cursor = conn.cursor()
        cursor.execute('DELETE FROM admin_sessions')
        conn.commit()
        conn.close()

        return {'success': True, 'message': 'Password admin berhasil diperbarui. Silakan login kembali.'}

    def send_error_response(self, code, message):
        content = json.dumps({"error": message}).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(content)))
        self.end_headers()
        self.wfile.write(content)

def run(server_class=HTTPServer, handler_class=GameTopupHTTPRequestHandler, port=8000):
    init_db()
    server_address = ('0.0.0.0', port)
    httpd = server_class(server_address, handler_class)
    print(f"Starting server on port {port}...")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping server.")
        httpd.server_close()

if __name__ == '__main__':
    port = int(os.environ.get('PORT', '8000'))
    run(port=port)
