import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './auth.ts';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'brokerage.sqlite');
export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('ADMIN', 'SELLER', 'BUYER')),
    phone TEXT NOT NULL DEFAULT '',
    company TEXT NOT NULL DEFAULT '',
    location TEXT NOT NULL DEFAULT '',
    bio TEXT NOT NULL DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS seller_submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reviewed_by_admin_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    product_name TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL,
    expected_price REAL NOT NULL CHECK(expected_price >= 0),
    agreed_price REAL,
    commission_rate REAL NOT NULL DEFAULT 12.0,
    additional_info TEXT NOT NULL DEFAULT '',
    photos_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING', 'IN_NEGOTIATION', 'ACCEPTED', 'REJECTED', 'PUBLISHED')),
    admin_notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    submission_id INTEGER UNIQUE REFERENCES seller_submissions(id) ON DELETE SET NULL,
    seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    admin_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    title TEXT NOT NULL,
    short_description TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL,
    price REAL NOT NULL CHECK(price >= 0),
    condition_grade TEXT NOT NULL DEFAULT 'Mint',
    provenance_notes TEXT NOT NULL DEFAULT '',
    availability TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK(availability IN ('AVAILABLE', 'RESERVED', 'SOLD', 'UNAVAILABLE')),
    is_published INTEGER NOT NULL DEFAULT 0,
    is_featured INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS product_images (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    image_url TEXT NOT NULL,
    is_primary INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    admin_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    participant_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    participant_role TEXT NOT NULL CHECK(participant_role IN ('SELLER', 'BUYER')),
    subject TEXT NOT NULL DEFAULT 'Brokerage Desk Inquiry',
    submission_id INTEGER REFERENCES seller_submissions(id) ON DELETE SET NULL,
    product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
    submission_id INTEGER REFERENCES seller_submissions(id) ON DELETE SET NULL,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS purchase_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    buyer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    admin_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    offered_price REAL NOT NULL CHECK(offered_price >= 0),
    buyer_notes TEXT NOT NULL DEFAULT '',
    admin_notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING', 'UNDER_REVIEW', 'NEGOTIATING', 'APPROVED', 'COMPLETED', 'REJECTED', 'CANCELLED')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    purchase_request_id INTEGER NOT NULL UNIQUE REFERENCES purchase_requests(id) ON DELETE RESTRICT,
    product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    buyer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    admin_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    final_price REAL NOT NULL CHECK(final_price >= 0),
    broker_commission REAL NOT NULL DEFAULT 0,
    seller_payout REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'PENDING_SETTLEMENT' CHECK(status IN ('PENDING_SETTLEMENT', 'ESCROW_FUNDED', 'COMPLETED', 'CANCELLED')),
    notes TEXT NOT NULL DEFAULT '',
    completed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'INFO',
    link_tab TEXT NOT NULL DEFAULT '',
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS wishlists (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    buyer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(buyer_id, product_id)
  );

  CREATE TABLE IF NOT EXISTS activity_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    summary TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_submissions_seller ON seller_submissions(seller_id);
  CREATE INDEX IF NOT EXISTS idx_products_published ON products(is_published, availability);
  CREATE INDEX IF NOT EXISTS idx_conversations_participant ON conversations(participant_id, participant_role);
  CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id);
  CREATE INDEX IF NOT EXISTS idx_requests_buyer ON purchase_requests(buyer_id);
  CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);
`);

export function seedInitialData(): void {
  const countRow = db.prepare('SELECT COUNT(*) AS count FROM users').get() as {
    count: number;
  };
  if (countRow && countRow.count > 0) {
    return;
  }

  const adminPasscode = process.env.ADMIN_PASSCODE?.trim();
  const adminPasswordHash = adminPasscode
    ? hashPassword(adminPasscode)
    : 'UNCLAIMED';

  const insertUser = db.prepare(`
    INSERT INTO users (name, email, password_hash, role, phone, company, location, bio)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const adminRes = insertUser.run(
    'Arthur Mercer',
    'broker@mercervale.com',
    adminPasswordHash,
    'ADMIN',
    '+44 20 7946 0182',
    'Mercer & Vale Brokerage',
    'London · Mayfair',
    'Principal Broker overseeing private consignments, valuation mandates, and buyer acquisitions.'
  );
  const adminId = Number(adminRes.lastInsertRowid);

  const seller1Res = insertUser.run(
    'Elena Vance',
    'elena.vance@atelier.ch',
    'SEEDED_SAMPLE_ACCOUNT',
    'SELLER',
    '+41 22 555 0149',
    'Atelier Vance Geneva',
    'Geneva, Switzerland',
    'Private horology and precision instrument collector.'
  );
  const seller1Id = Number(seller1Res.lastInsertRowid);

  const seller2Res = insertUser.run(
    'Julian Conti',
    'julian.conti@studio.it',
    'SEEDED_SAMPLE_ACCOUNT',
    'SELLER',
    '+39 02 555 0193',
    'Studio Conti Milano',
    'Milan, Italy',
    'Curator of architectural furniture, studio espresso machines, and reference audio.'
  );
  const seller2Id = Number(seller2Res.lastInsertRowid);

  const buyer1Res = insertUser.run(
    'Claire Beaumont',
    'claire.beaumont@arch.fr',
    'SEEDED_SAMPLE_ACCOUNT',
    'BUYER',
    '+33 1 55 50 01 12',
    'Beaumont Interiors',
    'Paris, France',
    'Architectural interior director sourcing collector pieces for private residences.'
  );
  const buyer1Id = Number(buyer1Res.lastInsertRowid);

  const buyer2Res = insertUser.run(
    'David Thorne',
    'david.thorne@private.uk',
    'SEEDED_SAMPLE_ACCOUNT',
    'BUYER',
    '+44 20 7946 0844',
    'Thorne Private Holdings',
    'Edinburgh, UK',
    'Private buyer specializing in mechanical timepieces and acoustic systems.'
  );
  const buyer2Id = Number(buyer2Res.lastInsertRowid);

  const insertSubmission = db.prepare(`
    INSERT INTO seller_submissions (
      seller_id, reviewed_by_admin_id, product_name, description, category,
      expected_price, agreed_price, commission_rate, additional_info, photos_json, status, admin_notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const imgWatch = '/src/assets/images/product_chronograph_watch_1796200857195.jpg';
  const imgEspresso = '/src/assets/images/product_espresso_machine_1796200857641.jpg';
  const imgChair = '/src/assets/images/product_lounge_chair_1796200857939.jpg';
  const imgCamera = '/src/assets/images/product_rangefinder_camera_1796200859399.jpg';
  const imgTurntable = '/src/assets/images/product_turntable_audio_1796200858085.jpg';

  const sub1 = Number(
    insertSubmission.run(
      seller1Id,
      adminId,
      'Aurélien Calibre 89 Mechanical Chronograph',
      'Full-set 2022 slate-dial column-wheel chronograph in brushed 904L steel. Complete with Geneva archive extract, presentation box, and original service papers.',
      'Watches & Horology',
      14000,
      14800,
      10,
      'Unpolished case, running +1s/day across all five positions.',
      JSON.stringify([imgWatch]),
      'PUBLISHED',
      'Authenticated by horology desk; agreed listing price $14,800 with 10% brokerage mandate.'
    ).lastInsertRowid
  );

  const sub2 = Number(
    insertSubmission.run(
      seller2Id,
      adminId,
      'La Sinfonia Dual-Boiler Walnut Espresso Machine',
      'Hand-assembled Milanese dual-boiler rotary-pump espresso machine clad in brushed stainless steel and oiled American walnut side panels with matching tamper.',
      'Culinary & Appliances',
      6000,
      6450,
      12,
      'Descaled and pressure-tested January 2026. 220V EU/UK specification.',
      JSON.stringify([imgEspresso]),
      'PUBLISHED',
      'Inspection complete; listed at $6,450.'
    ).lastInsertRowid
  );

  const sub3 = Number(
    insertSubmission.run(
      seller2Id,
      adminId,
      'Valkyrie Sculpted Walnut & Cognac Lounge Chair',
      'Architectural cantilevered lounge chair crafted from kiln-dried walnut and full-grain vegetable-tanned cognac aniline leather.',
      'Architectural Furniture',
      8200,
      8900,
      12,
      'Single-owner residential piece from Milan design studio.',
      JSON.stringify([imgChair]),
      'PUBLISHED',
      'Verified provenance; white-glove freight quote prepared.'
    ).lastInsertRowid
  );

  const sub4 = Number(
    insertSubmission.run(
      seller1Id,
      adminId,
      'Summit M-Brass 50mm f/1.4 Rangefinder Kit',
      'Numbered matte-black anodized brass rangefinder body paired with matched 50mm f/1.4 apochromatic prime lens. Crisp rangefinder patch and clean optics.',
      'Precision Optics',
      10500,
      11200,
      10,
      'Includes original brass lens hood and leather field case.',
      JSON.stringify([imgCamera]),
      'PUBLISHED',
      'Optical bench verified; listed at $11,200.'
    ).lastInsertRowid
  );

  const sub5 = Number(
    insertSubmission.run(
      seller2Id,
      adminId,
      'Reference Belt-Drive Walnut Audiophile Turntable',
      'Precision CNC-machined 6061 aluminum platter and isolated outboard motor mounted on a solid American walnut plinth with gimbaled tonearm.',
      'Audiophile Hi-Fi',
      7000,
      7600,
      12,
      'Moving-coil cartridge has under 120 hours of playback.',
      JSON.stringify([imgTurntable]),
      'PUBLISHED',
      'Acoustic check passed; published at $7,600.'
    ).lastInsertRowid
  );

  const sub6 = Number(
    insertSubmission.run(
      seller2Id,
      adminId,
      '1968 Italian Rosewood Architectural Credenza',
      'Restored mid-century four-door credenza with brass pulls and book-matched rosewood veneer. Ideal for executive boardrooms or private collections.',
      'Architectural Furniture',
      5800,
      5400,
      12,
      'CITES certificate on file for pre-1975 rosewood.',
      JSON.stringify([imgChair]),
      'IN_NEGOTIATION',
      'Awaiting seller confirmation on $5,400 net valuation and crating terms.'
    ).lastInsertRowid
  );

  const sub7 = Number(
    insertSubmission.run(
      seller1Id,
      null,
      'Geneva Observatory Brass Desk Chronometer',
      'Eight-day marine-grade gimbaled brass desk regulator in mahogany deck box, calibrated 1974.',
      'Watches & Horology',
      9200,
      null,
      12,
      'Includes original rating certificate from Geneva.',
      JSON.stringify([imgWatch]),
      'PENDING',
      ''
    ).lastInsertRowid
  );

  const insertProduct = db.prepare(`
    INSERT INTO products (
      submission_id, seller_id, admin_id, title, short_description, description,
      category, price, condition_grade, provenance_notes, availability, is_published, is_featured
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertProductImage = db.prepare(`
    INSERT INTO product_images (product_id, image_url, is_primary, sort_order)
    VALUES (?, ?, ?, ?)
  `);

  const p1 = Number(
    insertProduct.run(
      sub1,
      seller1Id,
      adminId,
      'Aurélien Calibre 89 Chronograph',
      'Full-set 2022 slate-dial column-wheel chronograph in brushed steel.',
      'Brokered directly from a private Geneva collection, this Aurélien Calibre 89 mechanical chronograph features a sunray slate dial, tachymeter bezel, and sapphire exhibition caseback. Independently inspected by our horology specialist and guaranteed authentic with original papers.',
      'Watches & Horology',
      14800,
      'Mint · Full Set',
      'Private Geneva vault consignment · Archive extract verified',
      'AVAILABLE',
      1,
      1
    ).lastInsertRowid
  );
  insertProductImage.run(p1, imgWatch, 1, 0);
  insertProductImage.run(p1, imgCamera, 0, 1);

  const p2 = Number(
    insertProduct.run(
      sub2,
      seller2Id,
      adminId,
      'La Sinfonia Dual-Boiler Espresso',
      'Handcrafted Italian dual-boiler brushed steel & walnut espresso machine.',
      'Built in small batches in Milan, the La Sinfonia pairs PID-regulated dual stainless steel boilers with sculpted walnut paddles and dual pressure gauges. Serviced, pressure-calibrated, and ready for immediate crated dispatch through our brokerage logistics desk.',
      'Culinary & Appliances',
      6450,
      'Near Mint · Serviced',
      'Milanese architectural studio · 2026 bench certification',
      'AVAILABLE',
      1,
      1
    ).lastInsertRowid
  );
  insertProductImage.run(p2, imgEspresso, 1, 0);

  const p3 = Number(
    insertProduct.run(
      sub3,
      seller2Id,
      adminId,
      'Valkyrie Sculpted Walnut Lounge Chair',
      'Architectural walnut frame upholstered in full-grain cognac aniline leather.',
      'A commanding centerpiece for modern living spaces or executive studies. The sculpted steam-bent walnut frame supports hand-stitched vegetable-tanned cognac cushions with supple patina and zero structural wear.',
      'Architectural Furniture',
      8900,
      'Excellent · Original Leather',
      'Private Milan residence · White-glove insured transport available',
      'AVAILABLE',
      1,
      1
    ).lastInsertRowid
  );
  insertProductImage.run(p3, imgChair, 1, 0);

  const p4 = Number(
    insertProduct.run(
      sub4,
      seller1Id,
      adminId,
      'Summit M-Brass 50mm Rangefinder',
      'Limited matte-black brass rangefinder body with 50mm f/1.4 prime lens.',
      'Precision mechanical rangefinder finished in matte black lacquer over solid brass, showing subtle brassing at the strap lugs. Optical alignment, shutter curtains, and aperture detents verified at our Zurich partner workshop.',
      'Precision Optics',
      11200,
      'Collector Grade · Boxed',
      'Single-owner collector kit · Optical certificate included',
      'RESERVED',
      1,
      0
    ).lastInsertRowid
  );
  insertProductImage.run(p4, imgCamera, 1, 0);

  const p5 = Number(
    insertProduct.run(
      sub5,
      seller2Id,
      adminId,
      'Reference Belt-Drive Walnut Turntable',
      'Machined aluminum platter & isolated motor on solid American walnut.',
      'Engineered for vanishingly low noise floor and pinpoint speed stability, this belt-drive reference turntable combines an 11kg damped aluminum platter, precision gimbal tonearm, and solid walnut plinth.',
      'Audiophile Hi-Fi',
      7600,
      'Mint · <120 Hours',
      'Acoustically tested · Custom flight case included',
      'AVAILABLE',
      1,
      0
    ).lastInsertRowid
  );
  insertProductImage.run(p5, imgTurntable, 1, 0);

  const p6 = Number(
    insertProduct.run(
      null,
      seller2Id,
      adminId,
      '1974 Atelier Milanese Espresso Barista Set',
      'Restored commercial lever espresso set acquired through private brokerage.',
      'Archival Italian lever machine and matching brass doser grinder restored to factory tolerances and placed with a private Paris architectural studio.',
      'Culinary & Appliances',
      8900,
      'Restored Archival',
      'Private Milan collection · Completed brokerage sale',
      'SOLD',
      1,
      0
    ).lastInsertRowid
  );
  insertProductImage.run(p6, imgEspresso, 1, 0);

  // Conversations (strictly Admin <-> Seller or Admin <-> Buyer)
  const insertConv = db.prepare(`
    INSERT INTO conversations (admin_id, participant_id, participant_role, subject, submission_id, product_id)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const insertMsg = db.prepare(`
    INSERT INTO messages (conversation_id, sender_id, body, product_id, submission_id, is_read)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const convSeller1 = Number(
    insertConv.run(
      adminId,
      seller1Id,
      'SELLER',
      'Mandate: Geneva Observatory Desk Chronometer',
      sub7,
      null
    ).lastInsertRowid
  );
  insertMsg.run(
    convSeller1,
    seller1Id,
    'Hello Arthur, I have submitted the 1974 Geneva Observatory Brass Chronometer for evaluation. I am targeting $9,200 gross.',
    null,
    sub7,
    1
  );
  insertMsg.run(
    convSeller1,
    adminId,
    'Thank you Elena. Our horology desk has received the photos and rating certificate. I will review the archive serial numbers and send our valuation proposal shortly.',
    null,
    sub7,
    0
  );

  const convSeller2 = Number(
    insertConv.run(
      adminId,
      seller2Id,
      'SELLER',
      'Price Negotiation: 1968 Rosewood Credenza',
      sub6,
      null
    ).lastInsertRowid
  );
  insertMsg.run(
    convSeller2,
    adminId,
    'Julian, based on comparable Milan auctions this quarter, we recommend listing the 1968 credenza at $5,400 with a 12% brokerage fee. Please confirm if these terms work.',
    null,
    sub6,
    0
  );

  const convBuyer1 = Number(
    insertConv.run(
      adminId,
      buyer1Id,
      'BUYER',
      'Acquisition Inquiry: Valkyrie Lounge Chair',
      null,
      p3
    ).lastInsertRowid
  );
  insertMsg.run(
    convBuyer1,
    buyer1Id,
    'Good afternoon, I would like to confirm freight lead time to Paris for the Valkyrie Walnut Lounge Chair and whether the $8,900 listing includes crating.',
    p3,
    null,
    1
  );
  insertMsg.run(
    convBuyer1,
    adminId,
    'Bonjour Claire. Insured white-glove transport to Paris takes 5 business days and custom wooden crating is included in our brokerage fee. Shall I prepare an acquisition agreement?',
    p3,
    null,
    0
  );

  const convBuyer2 = Number(
    insertConv.run(
      adminId,
      buyer2Id,
      'BUYER',
      'Inquiry: Summit M-Brass 50mm Rangefinder',
      null,
      p4
    ).lastInsertRowid
  );
  insertMsg.run(
    convBuyer2,
    buyer2Id,
    'Hello Arthur, I submitted a formal purchase request on the Summit M-Brass kit at $10,950. Please let me know when escrow details are ready.',
    p4,
    null,
    0
  );

  // Purchase Requests & Sample Transaction
  const insertReq = db.prepare(`
    INSERT INTO purchase_requests (
      buyer_id, product_id, admin_id, offered_price, buyer_notes, admin_notes, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const req1 = Number(
    insertReq.run(
      buyer2Id,
      p4,
      adminId,
      10950,
      'Ready for immediate wire transfer once optical certificate scan is confirmed.',
      'Coordinating final net price confirmation with consignor.',
      'NEGOTIATING'
    ).lastInsertRowid
  );

  const req2 = Number(
    insertReq.run(
      buyer1Id,
      p6,
      adminId,
      8900,
      'Full asking price offer including Paris white-glove delivery.',
      'Escrow funded and delivery scheduled.',
      'COMPLETED'
    ).lastInsertRowid
  );

  // Completed transaction record for historical statistics
  db.prepare(`
    INSERT INTO transactions (
      purchase_request_id, product_id, buyer_id, seller_id, admin_id,
      final_price, broker_commission, seller_payout, status, notes, completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
  `).run(
    req2,
    p6,
    buyer1Id,
    seller2Id,
    adminId,
    8900,
    1068,
    7832,
    'COMPLETED',
    'Settled via escrow; insured white-glove delivery completed to Paris.'
  );

  // Sample wishlist
  db.prepare(`INSERT INTO wishlists (buyer_id, product_id) VALUES (?, ?)`).run(
    buyer1Id,
    p2
  );
  db.prepare(`INSERT INTO wishlists (buyer_id, product_id) VALUES (?, ?)`).run(
    buyer2Id,
    p1
  );

  // Notifications
  const insertNotif = db.prepare(`
    INSERT INTO notifications (user_id, title, body, type, link_tab, is_read)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insertNotif.run(
    adminId,
    'New Seller Submission',
    'Elena Vance submitted Geneva Observatory Brass Desk Chronometer for valuation.',
    'SUBMISSION',
    'submissions',
    0
  );
  insertNotif.run(
    adminId,
    'Purchase Request Active',
    'David Thorne submitted an offer of $10,950 for Summit M-Brass 50mm Rangefinder.',
    'REQUEST',
    'requests',
    0
  );
  insertNotif.run(
    seller1Id,
    'Submission Under Review',
    'Broker Arthur Mercer replied regarding your Geneva Observatory Brass Desk Chronometer.',
    'MESSAGE',
    'messages',
    0
  );
  insertNotif.run(
    buyer2Id,
    'Negotiation In Progress',
    'Your purchase request #' + req1 + ' for Summit M-Brass 50mm Rangefinder is in negotiation.',
    'REQUEST',
    'requests',
    0
  );

  // Activity logs
  const insertActivity = db.prepare(`
    INSERT INTO activity_logs (actor_id, action, summary) VALUES (?, ?, ?)
  `);
  insertActivity.run(
    adminId,
    'LISTING_PUBLISHED',
    'Published Aurélien Calibre 89 Chronograph ($14,800) to public marketplace.'
  );
  insertActivity.run(
    adminId,
    'TRANSACTION_COMPLETED',
    'Completed brokerage settlement for Valkyrie Sculpted Walnut Lounge Chair ($8,900).'
  );
  insertActivity.run(
    seller1Id,
    'SUBMISSION_CREATED',
    'Elena Vance submitted Geneva Observatory Brass Desk Chronometer for review.'
  );
  insertActivity.run(
    buyer2Id,
    'PURCHASE_REQUEST_CREATED',
    'David Thorne placed a $10,950 purchase request on Summit M-Brass 50mm Rangefinder.'
  );
}

seedInitialData();
