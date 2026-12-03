import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './auth.ts';

const dataDir = process.env.DATA_DIR?.trim()
  ? path.resolve(process.env.DATA_DIR.trim())
  : path.resolve(process.cwd(), 'data');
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
    'JoJovaniko Brokerage',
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
    'Gurgurtuu manneen ammayyaa fi konkolaattota elektirikii qulqullina olaanaa.'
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
    'Dhiyeessaa viillaalee ammayyaa fi konkolaattota isportii dhuunfaa.'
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
    'Bittuu manneen jireenyaa ammayyaa fi viillaalee qananiisaa.'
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
    'Bittuu dhuunfaa konkolaattota elektirikii fi manneen magaalaa irraa.'
  );
  const buyer2Id = Number(buyer2Res.lastInsertRowid);

  const insertSubmission = db.prepare(`
    INSERT INTO seller_submissions (
      seller_id, reviewed_by_admin_id, product_name, description, category,
      expected_price, agreed_price, commission_rate, additional_info, photos_json, status, admin_notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const imgSuv = '/src/assets/images/car_silver_suv.jpg';
  const imgVilla = '/src/assets/images/house_modern_villa.jpg';
  const imgCoupe = '/src/assets/images/car_midnight_coupe.jpg';
  const imgHillside = '/src/assets/images/house_hillside_residence.jpg';
  const imgSedan = '/src/assets/images/car_graphite_sedan.jpg';
  const imgEstate = '/src/assets/images/house_courtyard_estate.jpg';

  const sub1 = Number(
    insertSubmission.run(
      seller1Id,
      adminId,
      'Konkolaataa SUV Elektirikii — Silver Crossover 2025',
      "Konkolaataan SUV elektirikii kun mootora humna guddaa qabuu fi baatrii fageenya dheeraa deemuun kan hojjetame yoo ta'u, keessi isaa gogaa qulqullina olaanaa fi teeknooloojii nageenyaa guutuu qaba.",
      'Konkolaattota SUV',
      90000,
      94500,
      10,
      "Kilomeetira 1,200 qofa deeme, qorannoo mekaanikaa guutuu darbeera.",
      JSON.stringify([imgSuv]),
      'PUBLISHED',
      "Ogeessota keenyaan qoratamee gatii $94,500 irratti mirkanaa'eera."
    ).lastInsertRowid
  );

  const sub2 = Number(
    insertSubmission.run(
      seller2Id,
      adminId,
      'Viillaa Ammayyaa Fuuldura Bishaanii — Modern Glass Villa',
      "Viillaa abbaa darbii lamaa fuullee fi dhagaa gurraachaan ijaarame, kutaa ciisichaa afur, barkoo daakuu (infinity pool) fi mooraa bal'aa kan qabu.",
      'Manneen Viillaa',
      1200000,
      1250000,
      8,
      'Kaartaan lafaa fi hayyamni ijaarsaa guutuun ni jira.',
      JSON.stringify([imgVilla]),
      'PUBLISHED',
      'Qulqullinni ijaarsaa mirkanaa\'ee gatii $1,250,000 tiin gabaaf baheera.'
    ).lastInsertRowid
  );

  const sub3 = Number(
    insertSubmission.run(
      seller2Id,
      adminId,
      'Konkolaataa Isportii — Midnight Blue Coupe',
      "Konkolaataa isportii halluu cuquliisa dukkanaa qabu, boca qilleensa mormuu hin dandeenye, mootora humna cimaa fi teessuma isportii mijataa qabu.",
      'Konkolaattota Isportii',
      122000,
      128000,
      10,
      'Abbaa tokkicha irraa kan dhufe, tajaajilli suphaa isaa yeroo hundaa guutuudha.',
      JSON.stringify([imgCoupe]),
      'PUBLISHED',
      'Ragaa abbummaa mirkanaa\'ee gatii $128,000 tiin maxxanfameera.'
    ).lastInsertRowid
  );

  const sub4 = Number(
    insertSubmission.run(
      seller1Id,
      adminId,
      'Mana Jireenyaa Tulluu Irraa — Hillside Residence',
      "Mana jireenyaa ammayyaa tulluu irratti ijaarame kan balkoonii konkiriitii bal'aa, foddaa fuullee magaalaa guutuu mul'isuu fi garaajii konkolaataa lamaa qabu.",
      'Manneen Jireenyaa',
      950000,
      980000,
      8,
      'Gibirri manaa fi sanadni abbummaa seera qabeessi guutuudha.',
      JSON.stringify([imgHillside]),
      'PUBLISHED',
      'Ogeessota ijaarsaatiin ilaalamee gatii $980,000 tiin maxxanfameera.'
    ).lastInsertRowid
  );

  const sub5 = Number(
    insertSubmission.run(
      seller2Id,
      adminId,
      'Konkolaataa Sedan Elektirikii — Graphite Executive',
      "Konkolaataa seedaanii elektirikii halluu giraafaayitii qabu, sagalee malee callisee kan deemu, sirna oofuu ammayyaa fi keessa bal'aa namoota shaniif mijatu.",
      'Konkolaattota Elektirikii',
      82000,
      86500,
      10,
      'Baatriin isaa chaarjii tokkoon km 580 deema.',
      JSON.stringify([imgSedan]),
      'PUBLISHED',
      'Qorannoo teeknikaa darbee gatii $86,500 tiin maxxanfameera.'
    ).lastInsertRowid
  );

  const sub6 = Number(
    insertSubmission.run(
      seller2Id,
      adminId,
      'Mana Mooraa Gidduu-Galeessaa — Modern Townhouse',
      "Mana jireenyaa ammayyaa kutaa ciisichaa sadii, kushiinaa banaa fi mooraa magariisaa naannoo magaalaa gidduu keessatti argamu.",
      'Manneen Jireenyaa',
      640000,
      620000,
      8,
      'Kaartaan lafaa fi ragaa qulqullinaa qophaa\'aadha.',
      JSON.stringify([imgEstate]),
      'IN_NEGOTIATION',
      'Gurguraa waliin gatii $620,000 irratti mariin itti fufee jira.'
    ).lastInsertRowid
  );

  const sub7 = Number(
    insertSubmission.run(
      seller1Id,
      null,
      'Konkolaataa SUV Luxury Hybrid 2025',
      "Konkolaataa SUV hayibiridii qananiisaa kan boba'aa fi elektirikiin hojjetu, kilomeetira 4,500 qofa deeme fi keessa gogaa adii qabu.",
      'Konkolaattota SUV',
      110000,
      null,
      10,
      'Waaraantii dhaabbataa waggaa 3 hafuu ni qaba.',
      JSON.stringify([imgSuv]),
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
      'Konkolaataa SUV Elektirikii — Silver Crossover 2025',
      "Konkolaataa SUV elektirikii ammayyaa kan anniisaa qusatu, haala mudaa hin qabneefi teeknooloojii nageenyaa guutuu qabu.",
      "Konkolaataan SUV elektirikii kun mootora humna guddaa qabuu fi baatrii fageenya dheeraa deemuun kan hojjetame yoo ta'u, keessi isaa gogaa qulqullina olaanaa fi iskiriinii ammayyaatiin kan miidhagfameedha. Ogeessota konkolaataa keenyaan qoratamee ragaa abbummaa guutuu waliin bitaadhaaf qophaa'eera.",
      'Konkolaattota SUV',
      94500,
      'Haaraa · Qulqullina Olaanaa',
      "Ragaa abbummaa fi qorannoon mekaanikaa JoJovaniko tiin mirkanaa'e.",
      'AVAILABLE',
      1,
      1
    ).lastInsertRowid
  );
  insertProductImage.run(p1, imgSuv, 1, 0);
  insertProductImage.run(p1, imgSedan, 0, 1);

  const p2 = Number(
    insertProduct.run(
      sub2,
      seller2Id,
      adminId,
      'Viillaa Ammayyaa Fuuldura Bishaanii — Modern Glass Villa',
      "Viillaa abbaa darbii lamaa fuullee fi dhagaa gurraachaan ijaarame, barkoo daakuu fi mooraa bal'aa kan qabu.",
      "Viillaan ammayyaa kun kutaa ciisichaa afur, kutaa keessummootaa bal'aa fuullee guddaan marfame, kushiinaa ammayyaa fi barkoo bishaanii (infinity pool) ifa bishaan jalaa qabu of keessaa qaba. Naannoo tasgabbii fi nageenya olaanaa qabu keessatti kan argamu yoo ta'u, sanadni lafaa fi ijaarsaa isaa guutummaatti mirkanaa'eera.",
      'Manneen Viillaa',
      1250000,
      'Ijaarsa Haaraa · Xumura Olaanaa',
      "Kaartaan lafaa fi hayyamni ijaarsaa seera qabeessi birookarii keenyaan mirkanaa'eera.",
      'AVAILABLE',
      1,
      1
    ).lastInsertRowid
  );
  insertProductImage.run(p2, imgVilla, 1, 0);
  insertProductImage.run(p2, imgEstate, 0, 1);

  const p3 = Number(
    insertProduct.run(
      sub3,
      seller2Id,
      adminId,
      'Konkolaataa Isportii — Midnight Blue Coupe',
      "Konkolaataa isportii halluu cuquliisa dukkanaa qabu, saffisa olaanaa fi bifa ammayyaatiin hojjetame.",
      "Konkolaataan isportii Midnight Coupe kun boca qilleensa mormuu hin dandeenye, mootora humna cimaa fi teessuma isportii mijataa qaba. Kilomeetira xiqqoo qofa kan deeme yoo ta'u, tajaajilli suphaa yeroo hundaa dhaabbata beekamaadhaan kan raawwatameefidha.",
      'Konkolaattota Isportii',
      128000,
      'Mudaa Hin Qabne · Kilomeetira Xiqqoo',
      'Abbaa tokkicha irraa kan dhufe · Seenaan suphaa isaa guutuudha.',
      'AVAILABLE',
      1,
      1
    ).lastInsertRowid
  );
  insertProductImage.run(p3, imgCoupe, 1, 0);

  const p4 = Number(
    insertProduct.run(
      sub4,
      seller1Id,
      adminId,
      'Mana Jireenyaa Tulluu Irraa — Hillside Residence',
      "Mana jireenyaa ammayyaa balkoonii bal'aa fi foddaa fuullee magaalaa guutuu mul'isu qabu.",
      "Manni jireenyaa kun tulluu irratti bifa ammayyaatiin kan ijaarame yoo ta'u, balkoonii konkiriitii bal'aa, kutaa jireenyaa ifa uumamaa gahaa argatu fi iddoo dhaabbii konkolaataa lamaa qaba. Qulqullinni ijaarsa isaa fi ragaa abbummaa isaa ogeessota keenyaan mirkanaa'eera.",
      'Manneen Jireenyaa',
      980000,
      "Baay'ee Gaarii · Qophaa'aa",
      'Sanadni abbummaa fi gibirri manaa kaffalamee xumurameera.',
      'RESERVED',
      1,
      0
    ).lastInsertRowid
  );
  insertProductImage.run(p4, imgHillside, 1, 0);

  const p5 = Number(
    insertProduct.run(
      sub5,
      seller2Id,
      adminId,
      'Konkolaataa Sedan Elektirikii — Graphite Executive',
      "Konkolaataa seedaanii elektirikii halluu giraafaayitii qabu, imala hojii fi maatii gidduu-galeessaaf mijataa.",
      "Konkolaataan sedan elektirikii kun sagalee malee callisee kan deemu, sirna oofuu ammayyaa fi keessa bal'aa namoota shaniif mijatu qaba. Baatriin isaa chaarjii tokkoon fageenya dheeraa kan deemuufi dhiyeenya qorannoo mekaanikaa darbeedha.",
      'Konkolaattota Elektirikii',
      86500,
      'Haaraa · Qulqullina Olaanaa',
      'Birookarii keenyaan qoratame · Waraqaa ragaa guutuu waliin.',
      'AVAILABLE',
      1,
      0
    ).lastInsertRowid
  );
  insertProductImage.run(p5, imgSedan, 1, 0);

  const p6 = Number(
    insertProduct.run(
      null,
      seller2Id,
      adminId,
      'Mana Mooraa Ammayyaa — Courtyard Glass Estate',
      "Mana qananiisaa muka dukkanaa fi fuulleen ijaarame kan mooraa bal'aa qabu (kan gurgurame).",
      "Manni mooraa ammayyaa kun muka qulqullina olaanaa fi fuullee bal'aadhaan kan ijaarame yoo ta'u, iddoo jireenyaa tasgabbii qabu, mooraa magariisaa fi daandii konkolaataa ifa ammayyaan miidhagfame qaba. Waliigalteen gurgurtaa isaa karaa birookarii keenyaatiin milkaa'inaan xumurameera.",
      'Manneen Viillaa',
      1450000,
      'Gurgurame · Seenaa Qabeessa',
      'Gurgurtaa dhuunfaa birookarii keenyaatiin xumurame.',
      'SOLD',
      1,
      0
    ).lastInsertRowid
  );
  insertProductImage.run(p6, imgEstate, 1, 0);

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
      'Mandate: Konkolaataa SUV Luxury Hybrid 2025',
      sub7,
      null
    ).lastInsertRowid
  );
  insertMsg.run(
    convSeller1,
    seller1Id,
    'Akkam Arthur, konkolaataa SUV Hybrid 2025 qorannoo fi gurgurtaaf dhiyeesseera. Gatiin yaade $110,000 dha.',
    null,
    sub7,
    1
  );
  insertMsg.run(
    convSeller1,
    adminId,
    'Galatoomi Elena. Suuraa fi ragaa konkolaataa arganneerra. Ogeessonni keenya qoratanii tilmaama gatii siif ergu.',
    null,
    sub7,
    0
  );

  const convSeller2 = Number(
    insertConv.run(
      adminId,
      seller2Id,
      'SELLER',
      'Marii Gatii: Mana Mooraa Gidduu-Galeessaa',
      sub6,
      null
    ).lastInsertRowid
  );
  insertMsg.run(
    convSeller2,
    adminId,
    'Julian, gabaa ammaa irratti hundaa\'uun mana kana gatii $620,000 tiin dhiyeessuu gorsina. Waliigaltuu?',
    null,
    sub6,
    0
  );

  const convBuyer1 = Number(
    insertConv.run(
      adminId,
      buyer1Id,
      'BUYER',
      'Gaaffii Bittaa: Konkolaataa Isportii Midnight Blue Coupe',
      null,
      p3
    ).lastInsertRowid
  );
  insertMsg.run(
    convBuyer1,
    buyer1Id,
    'Akkam ooltan, konkolaataa Midnight Blue Coupe kana ilaaluuf yoom dhufuu danda\'a? Geejjibni gara Paarisii jiraa?',
    p3,
    null,
    1
  );
  insertMsg.run(
    convBuyer1,
    adminId,
    'Akkam Claire. Konkolaataan kun qophaa\'aadha; geejjibni wabii guutuu qabu guyyoota hojii 5 keessatti ni raawwatama.',
    p3,
    null,
    0
  );

  const convBuyer2 = Number(
    insertConv.run(
      adminId,
      buyer2Id,
      'BUYER',
      'Gaaffii: Mana Jireenyaa Tulluu Irraa (Hillside Residence)',
      null,
      p4
    ).lastInsertRowid
  );
  insertMsg.run(
    convBuyer2,
    buyer2Id,
    'Akkam Arthur, Mana Jireenyaa Tulluu Irraa irratti gaaffii bittaa $960,000 dhiyeesseera. Sanada abbummaa naaf mirkaneessaa.',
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
      960000,
      'Erga sanadni abbummaa mirkanaa\'ee booda kaffaltii baankiitiin raawwachuuf qophiidha.',
      'Gurguraa waliin gatii dhumaa irratti mari\'achaa jirra.',
      'NEGOTIATING'
    ).lastInsertRowid
  );

  const req2 = Number(
    insertReq.run(
      buyer1Id,
      p6,
      adminId,
      1450000,
      'Gatii guutuudhaan Mana Mooraa Ammayyaa bituuf waliigaleera.',
      'Kaffaltiin xumuramee dabarsi abbummaa raawwatameera.',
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
    1450000,
    116000,
    1334000,
    'COMPLETED',
    'Kaffaltiin eegamee dabarsi abbummaa manaa milkaa\'inaan xumurameera.'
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
    'Dhiyeessii Gurguraa Haaraa',
    'Elena Vance konkolaataa SUV Luxury Hybrid 2025 qorannoof ergite.',
    'SUBMISSION',
    'submissions',
    0
  );
  insertNotif.run(
    adminId,
    'Gaaffii Bittaa Haaraa',
    'David Thorne Mana Jireenyaa Tulluu Irraa irratti gatii $960,000 dhiyeesse.',
    'REQUEST',
    'requests',
    0
  );
  insertNotif.run(
    seller1Id,
    'Dhiyeessiin Qorannoo Irra Jira',
    'Birookarii Arthur Mercer konkolaataa SUV Luxury Hybrid 2025 irratti deebii siif erge.',
    'MESSAGE',
    'messages',
    0
  );
  insertNotif.run(
    buyer2Id,
    'Mariin Gatii Itti Fufee Jira',
    'Gaaffiin bittaa kee #' + req1 + ' Mana Jireenyaa Tulluu Irraa irratti marii irra jira.',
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
    'Konkolaataa SUV Elektirikii — Silver Crossover 2025 ($94,500) gabaaf maxxanfame.'
  );
  insertActivity.run(
    adminId,
    'TRANSACTION_COMPLETED',
    'Waliigalteen gurgurtaa Mana Mooraa Ammayyaa ($1,450,000) milkaa\'inaan xumurame.'
  );
  insertActivity.run(
    seller1Id,
    'SUBMISSION_CREATED',
    'Elena Vance konkolaataa SUV Luxury Hybrid 2025 qorannoof dhiyeessite.'
  );
  insertActivity.run(
    buyer2Id,
    'PURCHASE_REQUEST_CREATED',
    'David Thorne Mana Jireenyaa Tulluu Irraa irratti gaaffii bittaa $960,000 galche.'
  );
}

seedInitialData();
