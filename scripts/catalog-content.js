#!/usr/bin/env node
/* One-time content migration: writes the full department catalog (descriptions, sections, FAQs, keywords)
   into data.json. After this runs, everything is edited from /admin/ → Sections & Products.
   Usage: node scripts/catalog-content.js   (keeps any products already added in the admin) */
const fs = require('fs'), path = require('path');
const FILE = path.join(__dirname, '..', 'data.json');
const D = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const old = Object.fromEntries(D.categories.map(c => [c.id, c]));
const keep = (...ids) => ids.flatMap(id => (old[id] && old[id].products) || []);

const ASK = "Don't see it? Ask Wayne — tell us the item, size and color and he'll do his best to get it for you.";

const C = [
  {
    id: 'mens-clothing', title: "Men's Clothing", icon: '👕', color: '#283593', mode: 'in-store', showInNav: false,
    subtitle: 'Tees • Hoodies • Sweats • Jeans • Shorts • Everyday Essentials',
    description: "Everyday men's clothing in Altadena — T-shirts, hoodies, sweatshirts, joggers, jeans, shorts and basics in regular and big sizes. Stop by the store or ask us to find a specific item.",
    seoTitle: "Men's Clothing Store in Altadena & Pasadena | Tees, Hoodies, Jeans | Wayne's Fashion",
    seoDescription: "Men's clothing at Wayne's Fashion, 2308 N Lincoln Ave, Altadena: T-shirts, heavyweight tees, hoodies, sweatshirts, joggers, jeans, shorts and everyday basics. Ask about sizes or special orders.",
    keywords: { primary: "men's clothing Altadena", secondary: ["men's clothing store near me", "men's clothing Pasadena", 'heavyweight T-shirts near me', "men's hoodies and sweatshirts", "men's casual clothing", "affordable men's clothing near me", "men's streetwear store"] },
    blocks: [
      { h: "Men's clothing in the store", p: "Wayne's Fashion has dressed Altadena since 1978. The men's side of the store is built around clothes you wear every day: comfortable, durable pieces at fair prices. Stock changes with the seasons and with deliveries, so the list below describes the kinds of items we carry rather than a fixed inventory. Call, text or send an inquiry and we'll tell you what's on the shelf right now." },
      { h: 'What you can find', items: [
        'T-shirts — plain crew neck tees, heavyweight tees and graphic tees',
        'Polo shirts and casual button-up shirts',
        'Hoodies and sweatshirts — pullover and zip-up',
        'Joggers and sweatpants',
        'Jeans and casual pants',
        'Shorts — casual, athletic and sweat shorts',
        'Streetwear and athletic-style pieces',
        'Everyday essentials — undershirts, socks and underwear (see Socks & Underwear)'] },
      { h: 'Fits, sizes and materials', p: "Most tees, fleece and sweats are cotton or cotton-poly blends. Heavyweight tees use a thicker knit that holds its shape and sits a little looser; standard tees are lighter for warm Altadena afternoons. Fleece hoodies and sweatshirts are brushed on the inside for warmth. We try to keep a range from small through big sizes — if you need 3XL and up, or a specific inseam, ask and we'll check or order it." },
      { h: 'Make it yours', p: "Any plain tee, hoodie or sweatshirt can be custom printed in-house. Add a name, logo, team or event design — see Screen Printing." },
      { h: 'How to buy', p: "Men's clothing is sold in-store at 2308 N Lincoln Ave. Items aren't listed for online checkout because stock moves fast — use Inquire About Availability with the item, size and color you want and we'll reply with price and availability, hold it for pickup, or arrange local delivery." }],
    faq: [
      { q: "Do you carry big and tall men's sizes?", a: 'We carry a range of sizes and can often order larger sizes. Send an inquiry with your size and the item you want.' },
      { q: 'Can you print on the shirts and hoodies you sell?', a: 'Yes. Buy a blank and have it custom printed — one piece or a bulk order. Ask for a screen printing quote.' },
      { q: 'Can I order online?', a: "Men's clothing is in-store. Send an inquiry and we'll confirm price and availability, then hold it for pickup or arrange delivery." }],
    related: ['womens-clothing', 'sportswear', 'hats-beanies', 'socks-underwear', 'screen-printing'],
    products: keep('mens-apparel')
  },
  {
    id: 'womens-clothing', title: "Women's Clothing", icon: '👚', color: '#c2185b', mode: 'in-store', showInNav: false,
    subtitle: 'Tees • Tops • Hoodies • Leggings • Joggers • Everyday Basics',
    description: "Casual women's clothing in Altadena — T-shirts, tops, hoodies, sweatshirts, leggings, joggers, shorts and everyday basics. Visit the store or send an inquiry for a specific size or style.",
    seoTitle: "Women's Clothing Store in Altadena & Pasadena | Casual Tops, Hoodies, Leggings | Wayne's Fashion",
    seoDescription: "Women's casual clothing at Wayne's Fashion in Altadena: tees, tops, hoodies, sweatshirts, leggings, joggers, shorts and basics. In-store shopping, special orders and custom printing.",
    keywords: { primary: "women's clothing Altadena", secondary: ["women's clothing stores near me", "women's casual clothing Altadena", "women's sportswear Pasadena", "affordable women's fashion", "women's hoodies and sweatshirts", 'leggings near me'] },
    blocks: [
      { h: "Women's clothing at Wayne's", p: "Our women's selection focuses on comfortable, easy-to-wear casual clothes — the pieces you reach for on errands, at the gym, at the game or around the house. What's on the rack changes with the season, so think of this page as a guide to what we carry. Tell us what you're looking for and we'll check the store for you." },
      { h: 'What you can find', items: [
        "Women's T-shirts — fitted, relaxed and graphic tees",
        'Casual tops',
        'Hoodies and sweatshirts — pullovers, zip-ups and crewnecks',
        'Leggings and athletic wear',
        'Joggers and sweatpants',
        'Shorts',
        'Everyday basics',
        'Fashion and clothing accessories (see Accessories and Hats & Beanies)'] },
      { h: 'Comfort and fit', p: "Leggings and athletic pieces are stretch knits made to move with you; fleece hoodies and joggers are soft and warm for cool evenings. Women's-cut tees are shaped through the body, while unisex tees fit straighter and roomier — if you're between sizes, ask which way a style runs. We'll do our best to find your size, and we can special-order sizes or colors that aren't in stock." },
      { h: 'Custom and matching outfits', p: "Planning a birthday, girls' trip, family reunion or team event? We can print matching shirts and hoodies in women's and unisex cuts. See Screen Printing for a quote." },
      { h: 'How to buy', p: "Women's clothing is sold in-store. Use Inquire About Availability to ask about a style, size or color — we'll reply with price and availability and hold it for pickup or arrange local delivery." }],
    faq: [
      { q: "Do you have women's cut T-shirts for custom printing?", a: "We can print on women's and unisex cuts. Include sizes and quantities in your quote request." },
      { q: 'Can you find a size that is not on the rack?', a: "Often, yes. Send an inquiry with the item, size and color and Wayne will do his best to get it." }],
    related: ['mens-clothing', 'sportswear', 'accessories', 'socks-underwear', 'screen-printing'],
    products: keep('womens-apparel', 'casual-clothing')
  },
  {
    id: 'sportswear', title: 'Sportswear', icon: '🏀', color: '#1e88e5', mode: 'in-store', showInNav: false,
    subtitle: 'Athletic Wear • Team Apparel • Workout Clothes • Custom Team Gear',
    description: "Sportswear and athletic apparel in Altadena — athletic shirts, shorts, joggers, tracksuits, team apparel, sports socks and custom team uniforms printed in-house.",
    seoTitle: "Sportswear & Athletic Apparel in Altadena & Pasadena | Team Gear | Wayne's Fashion",
    seoDescription: "Sportswear at Wayne's Fashion in Altadena: athletic shirts, workout clothes, basketball shorts, joggers, tracksuits, team apparel and custom printed team uniforms. Inquire or request a quote.",
    keywords: { primary: 'sportswear store Altadena', secondary: ['athletic apparel near me', 'sportswear stores Pasadena', 'team apparel Altadena', 'workout clothing near me', 'custom team shirts Pasadena', 'basketball shorts near me', 'custom sportswear Los Angeles'] },
    blocks: [
      { h: 'Athletic apparel for practice, games and everyday wear', p: "Sportswear is one of Wayne's Fashion's original departments. We carry clothes made for movement — breathable shirts for workouts, shorts for the court, warm layers for early practices — and we print team gear right here in the shop. Inventory changes through the year, so ask us what's in stock." },
      { h: 'What you can find', items: [
        'Athletic and performance shirts',
        'Workout clothing',
        'Basketball apparel and sports shorts',
        'Joggers, sweatpants and tracksuits',
        'Hoodies and warm-up layers',
        'Athletic socks',
        'Team apparel and fan gear',
        'Caps, beanies and sports accessories (see Hats & Beanies)'] },
      { h: 'Materials', p: "Performance shirts and shorts are usually polyester knits that pull sweat away from the skin and dry quickly. Cotton and cotton-blend fleece is softer and warmer for warm-ups and everyday wear. Let us know the sport and how you'll use it and we'll point you to the right fabric." },
      { h: 'Custom team clothing', p: "Outfitting a team, league, school club or gym? We print names, numbers and logos on shirts, hoodies and shorts, for a few players or a whole league. Send your roster, colors and logo with a quote request — see Screen Printing for how it works." },
      { h: 'How to buy', p: "Sportswear is sold in-store. Use Inquire About Availability for a specific item, or Request a Quote for custom team gear." }],
    faq: [
      { q: 'Can you print names and numbers on jerseys or shirts?', a: 'Yes. Send your roster with names, numbers and sizes in a quote request.' },
      { q: 'Do you carry specific team or league apparel?', a: "Ask us. If we don't have it, Wayne will do his best to get it for you." }],
    related: ['screen-printing', 'hats-beanies', 'mens-clothing', 'womens-clothing', 'socks-underwear'],
    products: keep('sportswear')
  },
  {
    id: 'hats-beanies', title: 'Hats & Beanies', icon: '🧢', color: '#6d4c41', mode: 'in-store', showInNav: false,
    subtitle: 'Fitted • Snapback • Trucker • Dad Hats • Beanies • Custom Hats',
    description: 'Hats, caps and beanies in Altadena — fitted caps, snapbacks, adjustable and trucker hats, knit and cuffed beanies, plus custom printed hats for teams, businesses and events.',
    seoTitle: "Hats, Fitted Caps, Snapbacks & Beanies in Altadena | Custom Hats | Wayne's Fashion",
    seoDescription: "Shop hats at Wayne's Fashion in Altadena: fitted caps, snapbacks, adjustable and trucker hats, knit and cuffed beanies and winter hats. Custom printed hats for teams and businesses.",
    keywords: { primary: 'hats Altadena', secondary: ['hat store near me', 'fitted hats near me', 'snapback hats Pasadena', 'beanies near me', 'trucker hats', 'custom hats Los Angeles', 'custom printed hats'] },
    blocks: [
      { h: 'Caps and beanies for every head and every season', p: "Headwear has been a Wayne's Fashion staple for decades. Whether you wear a fitted every day, need a beanie for a cold morning, or want caps with your business logo, start here." },
      { h: 'Styles we carry', items: [
        'Fitted caps — sized to your head, with no adjustment strap',
        'Snapbacks — flat-brim caps with a plastic snap closure',
        'Adjustable caps and dad hats — strap or buckle back, usually curved brim',
        'Trucker hats — foam or structured front with a mesh back',
        'Sports hats and team caps',
        'Knit beanies and cuffed beanies',
        'Winter hats',
        'Custom printed hats'] },
      { h: 'How to choose a style', p: "Fitted caps are measured in hat sizes, so try one on in the store or tell us your size. Snapbacks and adjustable caps fit most adults. Trucker hats keep cool in the heat thanks to the mesh back. Knit beanies stretch to fit; cuffed beanies fold up at the brim for an extra layer over the ears." },
      { h: 'Custom hats', p: "We can add logos, names and designs to caps and beanies for crews, teams, businesses and events — see Screen Printing and Custom UV & 3D Prints, or request a quote and tell us the style, color and quantity." },
      { h: 'How to buy', p: "Hats and beanies are sold in-store. Ask about a style, team, color or size with Inquire About Availability." }],
    faq: [
      { q: 'What is the difference between a fitted hat and a snapback?', a: 'A fitted cap is sized and has a closed back; a snapback has an adjustable snap strap so one size fits most.' },
      { q: 'Can you put our logo on hats?', a: 'Yes. Request a quote with your logo, the hat style and the quantity.' }],
    related: ['sportswear', 'accessories', 'screen-printing', 'mens-clothing', 'womens-clothing'],
    products: []
  },
  {
    id: 'socks-underwear', title: 'Socks & Underwear', icon: '🧦', color: '#00897b', mode: 'in-store', showInNav: false,
    subtitle: 'Crew • Ankle • Athletic Socks • Boxers • Boxer Briefs • Undershirts',
    description: "Everyday socks, underwear and undershirts in Altadena — crew, ankle and athletic socks, men's boxers and boxer briefs, women's underwear and basics. Grab them in-store or ask us to set your sizes aside.",
    seoTitle: "Socks, Underwear & Undershirts in Altadena | Everyday Basics | Wayne's Fashion",
    seoDescription: "Everyday essentials at Wayne's Fashion, Altadena: crew, ankle, athletic and dress socks, boxers, boxer briefs, women's underwear and undershirts. In-store, or send an inquiry for your sizes.",
    keywords: { primary: 'socks and underwear Altadena', secondary: ['socks near me', 'athletic socks near me', 'boxer briefs near me', "men's underwear near me", 'undershirts near me', 'crew socks'] },
    blocks: [
      { h: 'Everyday essentials, close to home', p: "Running low on socks or undershirts? Wayne's keeps everyday basics on hand so you don't have to drive across town. We stock the essentials most people buy again and again; ask if you need a particular size or pack." },
      { h: 'What you can find', items: [
        'Crew socks — mid-calf, the everyday standard',
        'Ankle and low-cut socks',
        'Athletic socks — cushioned for sports and long days on your feet',
        'Casual and dress socks',
        "Men's boxers and boxer briefs",
        "Women's underwear",
        'Undershirts — crew neck, V-neck and tank styles',
        'Everyday basics'] },
      { h: 'Comfort notes', p: "Cotton and cotton-blend socks are soft and breathable for daily wear; cushioned athletic socks add padding at the heel and toe. Boxers fit loose; boxer briefs fit close with a longer leg. Undershirts come in crew necks to wear under a tee or V-necks to hide under an open collar." },
      { h: 'How to buy', p: 'Socks and underwear are sold in-store. Send an inquiry with the style and size and we will set them aside for pickup.' }],
    faq: [
      { q: 'Can I return socks or underwear?', a: 'Returns follow our refund policy: unworn items with tags may be returned within 14 days with a receipt for exchange or store credit. Ask in the store about opened packages.' },
      { q: 'Do you carry multi-packs?', a: "Packs vary with deliveries. Ask about the style and size you need." }],
    related: ['mens-clothing', 'womens-clothing', 'sportswear', 'accessories'],
    products: []
  },
  {
    id: 'accessories', title: 'Accessories', icon: '🔌', color: '#43a047', mode: 'in-store', showInNav: false,
    subtitle: 'Phone Chargers • Cables • Adapters • Power Banks • Clothing Accessories',
    description: 'Accessories at Wayne\'s Fashion in Altadena — phone chargers, charging cables, wall and car adapters, power banks, plus clothing and personal accessories. Ask about the exact connector or item you need.',
    seoTitle: "Phone Chargers, Cables, Power Banks & Accessories in Altadena | Wayne's Fashion",
    seoDescription: "Accessories at Wayne's Fashion, 2308 N Lincoln Ave, Altadena: phone chargers, USB-C and Lightning cables, wall and car adapters, power banks and clothing accessories. Ask what's in stock.",
    keywords: { primary: 'phone chargers Altadena', secondary: ['phone charger near me', 'charging cable near me', 'power bank near me', 'USB-C cable near me', 'car charger near me', 'accessories store Pasadena'] },
    blocks: [
      { h: 'The things you need, when you need them', p: "Forgot your charger? Need a longer cable for the car? Wayne's carries everyday accessories along with clothing, so you can take care of both in one stop." },
      { h: 'Phone and tech accessories', items: [
        'Phone chargers — wall chargers and car chargers',
        'Charging cables — check your phone\'s connector (USB-C, Lightning or Micro-USB)',
        'Adapters',
        'Power banks — portable batteries to charge on the go',
        'Audio accessories (see Music USB Drives & Speakers)'] },
      { h: 'Clothing and personal accessories', p: "We also carry apparel and personal accessories that change with the season, including hats, caps and beanies (see Hats & Beanies). Selection varies — ask us what's in the store today." },
      { h: 'Buying the right cable or charger', p: "Most newer Android phones and iPhone 15 and later use USB-C; earlier iPhones use Lightning; older devices often use Micro-USB. Bring your phone or tell us the model in your inquiry and we'll match the connector. For fast charging, the charger and the cable both need to support it." },
      { h: 'How to buy', p: "Accessories are sold in-store. Use Inquire About Availability and tell us your phone model or the item you're looking for." }],
    faq: [
      { q: 'Which cable does my phone use?', a: 'iPhone 15 and later and most Android phones use USB-C; iPhone 5 through 14 use Lightning. Tell us your model and we will match it.' },
      { q: "Can you order an accessory you don't have?", a: "Yes — Wayne will do his best to get it for you. Send an inquiry with the item." }],
    related: ['music-usb-speakers', 'hats-beanies', 'mens-clothing', 'womens-clothing'],
    products: keep('accessories')
  },
  {
    id: 'music-usb-speakers', title: 'Music USB Drives & Speakers', icon: '🔊', color: '#f9a825', mode: 'in-store', showInNav: false,
    subtitle: 'Music USB Drives • Bluetooth Speakers • USB Speakers • Audio Accessories',
    description: 'Music USB drives and speakers in Altadena — USB drives for car stereos and USB-compatible speakers, portable Bluetooth and rechargeable speakers, and audio accessories. Ask what\'s available today.',
    seoTitle: "Music USB Drives & Bluetooth Speakers in Altadena & Pasadena | Wayne's Fashion",
    seoDescription: "Music USB drives and speakers at Wayne's Fashion in Altadena: USB drives for car stereos and speakers, portable Bluetooth speakers, rechargeable and USB speakers and audio accessories.",
    keywords: { primary: 'music USB drives near me', secondary: ['USB music for cars', 'USB flash drive with music', 'Bluetooth speakers Altadena', 'portable speakers near me', 'music stores Altadena', 'music accessories Pasadena', 'USB speaker'] },
    blocks: [
      { h: 'Music on a USB drive', p: "Plug-and-play music for the car, the shop or the cookout. Music USB drives work with many car stereos and speakers that have a USB port. Collections change, so ask what's available now — tell us the kind of music you like and we'll show you what we have." },
      { h: 'Before you buy: check your player', items: [
        'Look for a USB-A port on your car stereo or speaker (the standard rectangular USB port)',
        'Most players read MP3 files from a USB drive; some also read other formats — check your manual',
        'Some older stereos only read smaller drives or a limited number of files or folders',
        'Newer cars with only USB-C ports may need an adapter',
        'Bring your questions — we can tell you what format and size a drive uses before you buy'] },
      { h: 'Speakers', p: "We carry speakers for home, work and outdoors. Bluetooth speakers pair with your phone wirelessly; many also have a USB port or memory-card slot to play a music USB drive directly, and some have FM radio. Rechargeable speakers charge by cable and run unplugged for a while — run time, power and water resistance depend on the model, so ask about the specific speaker." },
      { h: 'Using a music USB drive with a speaker', items: [
        'Charge or plug in the speaker and turn it on',
        'Insert the USB drive into the speaker\'s USB port',
        'Switch the speaker\'s mode to USB if it does not change automatically',
        'Use the speaker buttons to skip tracks and change volume'] },
      { h: 'How to buy', p: 'Music USB drives and speakers are sold in-store. Use Inquire About Availability for pricing, the current collections or a specific speaker.' }],
    faq: [
      { q: 'Will a music USB drive play in my car?', a: 'If your stereo has a USB port that plays music files, it usually will. Tell us your car or stereo model and we will help check.' },
      { q: 'What music is available?', a: 'Collections change. Ask us what is in the store today.' }],
    related: ['accessories', 'mens-clothing', 'sportswear'],
    products: keep('music')
  },
  {
    id: 'screen-printing', title: 'Screen Printing', icon: '🎨', color: '#1a1a1a', mode: 'quote', quote: true, showInNav: true,
    subtitle: 'Custom T-Shirts • Hoodies • Uniforms • Team, School, Church & Event Shirts',
    description: 'Custom screen printing in Altadena — your design on T-shirts, hoodies, hats and uniforms for businesses, schools, teams, churches, family reunions, birthdays and events. Send your artwork for a free quote.',
    seoTitle: "Custom Screen Printing in Altadena & Pasadena | Custom T-Shirts & Hoodies | Wayne's Fashion",
    seoDescription: "Custom screen printing at Wayne's Fashion, Altadena: T-shirts, hoodies, business uniforms, school, team, church, birthday and family reunion shirts. Send your design for a free quote.",
    keywords: { primary: 'screen printing Altadena', secondary: ['custom screen printing near me', 'screen printing Pasadena', 'custom T-shirt printing Los Angeles', 'bulk custom T-shirts', 'custom business shirts', 'family reunion T-shirt printing', 'custom team apparel', 'custom school shirts'] },
    blocks: [
      { h: 'Custom printing, done locally', p: "Screen printing is how Wayne's Fashion has made shirts for Altadena's teams, churches, schools, businesses and families for years. You bring the idea, logo or photo; we help get the artwork print-ready, print it and hand you the finished order here in the shop." },
      { h: 'What we print', items: [
        'Custom T-shirts and hoodies',
        'Business uniforms and custom logo apparel',
        'School and club shirts',
        'Team apparel — names and numbers',
        'Family reunion and birthday shirts',
        'Church group and ministry shirts',
        'Event, memorial and fundraiser shirts',
        'Promotional clothing and organization merchandise',
        'Personalized one-off pieces and bulk orders'] },
      { h: 'How screen printing works', p: "Each color in your design is printed through its own fine mesh screen, one layer at a time, then heat-cured so the ink bonds to the fabric. Because every color needs its own screen, screen printing is most cost-effective for multiple pieces of the same design, and the price per shirt usually drops as the quantity goes up. Bold, solid colors look sharpest. For one-off or very small orders, ask what we recommend." },
      { h: 'Artwork tips', items: [
        'Best: a vector file (AI, EPS, SVG or PDF) or a high-resolution PNG with a transparent background',
        'Phone photos and sketches are fine to start — we will tell you if the art needs cleanup',
        'Tell us the print location: front, back, sleeve or more than one',
        'List the ink colors and the garment color',
        'Fewer ink colors usually means a lower price'] },
      { h: 'Garments, quantities and timing', p: "We print on tees, long sleeves, hoodies, sweatshirts and more, in a range of colors and sizes. Pricing depends on quantity, number of ink colors, print locations and the garment. Production time depends on the size of the order and how busy the shop is — tell us your deadline and we will confirm whether we can make it before you pay." },
      { h: 'Get a quote', p: 'Use Request a Quote: describe the job, attach your logo or design, list sizes and quantities, and give us your date. We will reply with pricing and timing.' }],
    faq: [
      { q: 'Is there a minimum order?', a: 'Screen printing is priced for groups, and small orders are welcome — tell us your quantity and we will quote the best option.' },
      { q: 'Can you print a photo?', a: 'Often, yes, depending on the photo and the garment. Attach it to your quote request and we will advise.' },
      { q: 'How long does it take?', a: 'It depends on quantity and the schedule. Give us your deadline when you ask for a quote.' },
      { q: 'Can I bring my own shirts?', a: 'Ask in your quote request — we will let you know if your garments are suitable.' }],
    related: ['uv-printing', '3d-printing', 'sportswear', 'mens-clothing', 'womens-clothing', 'hats-beanies'],
    products: keep('screen-printing')
  },
  {
    id: 'uv-printing', title: 'UV Printing', icon: '🖨️', color: '#7b1fa2', mode: 'quote', quote: true, showInNav: false,
    subtitle: 'Full-Color Printing on Acrylic, Wood, Metal & More • Photo Gifts • Logo Merchandise',
    description: 'Custom UV printing for Altadena and Los Angeles — full-color logos, names and photos printed directly onto acrylic, wood, metal, glass, leather, phone cases, keychains, signs and more. Shop ready-made designs or request a custom quote.',
    seoTitle: "Custom UV Printing in Altadena & Los Angeles | Photo Gifts & Logo Merch | Wayne's Fashion",
    seoDescription: "Custom UV printing at Wayne's Fashion with Print Queen 3D: full-color photos, names and logos printed on acrylic, wood, metal and more — keychains, signs, photo gifts, event favors and business merch.",
    keywords: { primary: 'UV printing near me', secondary: ['custom UV printing', 'UV printing Altadena', 'custom full-color printing', 'personalized photo gifts', 'custom logo merchandise', 'direct-to-object printing', 'custom promotional products', 'personalized event favors'] },
    blocks: [
      { h: 'What is UV printing?', p: "UV printing (also called direct-to-object printing) sprays ink straight onto a surface and cures it instantly with ultraviolet light. The result is sharp, full-color artwork — including photos and gradients — on rigid items that a T-shirt press can't handle. Wayne's offers UV printing with our partner Print Queen 3D." },
      { h: 'Materials and items', items: [
        'Acrylic — keychains, signs, photo blocks, ornaments and table stands',
        'Wood — signs, plaques and keepsakes',
        'Metal and coated surfaces',
        'Glass and ceramic pieces',
        'Leather and faux-leather goods',
        'Phone cases and small accessories',
        '3D printed items finished with full-color artwork (see 3D Printing)'] },
      { h: 'Popular uses', items: [
        'Personalized photo gifts and holiday ornaments',
        'Business branding — logo signs, NFC tap-to-pay and review stands, promotional items',
        'Event favors for birthdays, weddings, showers and reunions',
        'Team and school keepsakes',
        'Memorial and tribute pieces'] },
      { h: 'Artwork and finish', p: "Send the highest-resolution image you have; PNG, JPG, PDF and vector files all work. Logos with transparent backgrounds print cleanest. White ink can be printed under colors so artwork stays bright on clear or dark materials. We will show you a proof for custom work." },
      { h: 'Shop or get a quote', p: 'Ready-made designs with prices are in our online Custom UV & 3D Prints store. For your own artwork, a bulk order or an item you don\'t see, use Request a Quote and attach your photo or logo.' }],
    faq: [
      { q: 'Can you print a photo?', a: 'Yes — photos are one of the best uses of UV printing. Send the original, highest-resolution file.' },
      { q: 'Is UV printing durable?', a: 'Cured UV ink bonds to the surface and resists everyday handling. Durability depends on the material and how the item is used; ask about your project.' },
      { q: 'Can I order in bulk for my business or event?', a: 'Yes. Tell us the item, quantity and date in your quote request.' }],
    related: ['3d-printing', 'custom-uv-3d-prints', 'screen-printing', 'hats-beanies'],
    products: []
  },
  {
    id: '3d-printing', title: '3D Printing', icon: '🧩', color: '#4527a0', mode: 'quote', quote: true, showInNav: false,
    subtitle: 'Name Keychains • Custom Gifts • Business Merch • Event Keepsakes • Prototypes',
    description: 'Custom 3D printing for Altadena and Los Angeles — personalized name keychains, gifts, signs, business merchandise, event keepsakes, functional parts and prototypes, in single pieces or small batches.',
    seoTitle: "Custom 3D Printing in Altadena & Los Angeles | Personalized Gifts & Prototypes | Wayne's Fashion",
    seoDescription: "Custom 3D printing at Wayne's Fashion with Print Queen 3D: personalized name keychains, gifts, signs, business merchandise, event keepsakes, functional prints and prototypes. Request a quote.",
    keywords: { primary: '3D printing near me', secondary: ['custom 3D printing Altadena', '3D printing Los Angeles', 'custom name keychains', 'personalized 3D printed gifts', '3D printed prototypes', 'small batch 3D printing', 'custom 3D printed business merchandise'] },
    blocks: [
      { h: 'Custom 3D printing', p: "3D printing builds an object layer by layer from a digital design, so it's ideal for personalized pieces, custom shapes and small runs that would be too expensive to mold. Wayne's offers 3D printing with Print Queen 3D, a Los Angeles 3D and UV print studio." },
      { h: 'What we make', items: [
        'Personalized name keychains and bag tags',
        'Custom gifts and holiday ornaments',
        'Signs, logos and desk displays',
        'Business merchandise and promotional products',
        'Event keepsakes and party favors',
        'Functional prints — holders, hooks, replacement parts',
        'Product prototypes and custom-sized pieces',
        'Small-batch and bulk production'] },
      { h: 'Materials and colors', p: "Most pieces are printed in PLA+ (a tough, everyday plastic) or PETG (stronger and more heat-resistant, good for functional parts and outdoor use). Filament comes in many colors, and multi-color prints are possible for names and logos. Pieces can also be finished with full-color UV printed artwork — see UV Printing." },
      { h: 'Sizing and files', p: "Tell us the size you need in inches or millimeters. If you have a design file (STL, 3MF or STEP), attach it; if not, send a sketch, photo or description and we can help design it. For parts that must fit something, include measurements." },
      { h: 'Shop or get a quote', p: 'Ready-made designs are in the Custom UV & 3D Prints store. For custom work, prototypes or bulk quantities, use Request a Quote.' }],
    faq: [
      { q: "I don't have a 3D file. Can you still make it?", a: 'Yes. Send a photo, sketch or description and we will quote the design and print.' },
      { q: 'How strong are 3D prints?', a: 'It depends on the material and design. PETG is a good choice for functional and outdoor parts.' },
      { q: 'Can you make 50 or 100 of the same item?', a: 'Yes — small-batch and bulk orders are welcome. Include the quantity in your quote request.' }],
    related: ['uv-printing', 'custom-uv-3d-prints', 'screen-printing'],
    products: []
  },
  Object.assign({}, old['custom-uv-3d-prints'], {
    icon: '🛒', mode: 'online', showInNav: true,
    keywords: { primary: 'custom UV and 3D prints online', secondary: ['personalized Christmas ornaments', 'NFC payment stand', 'UV printed keychains', 'custom gifts Los Angeles'] }
  }),
  {
    id: 'seasonal', title: 'Christmas Trees & Seasonal', icon: '🎄', color: '#c62828', mode: 'seasonal', showInNav: false,
    subtitle: 'Fresh-Cut Noble, Nordmann & Douglas Firs • Flocking • Stands • Holiday Items',
    description: "Seasonal offerings at Wayne's Fashion — our Altadena Christmas tree lot with fresh-cut Noble, Nordmann and Douglas firs (December), flocked trees, stands and water bowls, holiday gifts and community promotions.",
    seoTitle: "Christmas Trees & Seasonal Items in Altadena & Pasadena | Wayne's Fashion",
    seoDescription: "Seasonal at Wayne's Fashion, Altadena: fresh-cut Noble, Nordmann and Douglas fir Christmas trees in December, flocking, stands, pickup or local delivery, holiday gifts and community promotions.",
    keywords: { primary: 'Christmas trees Altadena', secondary: ['Christmas tree lot near me', 'fresh cut Christmas trees Pasadena', 'Christmas tree delivery Altadena', 'Noble fir Christmas tree', 'Nordmann fir', 'Douglas fir Christmas tree'] },
    blocks: [
      { h: 'The Wayne\'s Fashion Christmas tree lot', p: "Every December the lot at 2308 N Lincoln Ave fills with fresh-cut Christmas trees. Order online and pick up at the lot, or choose local delivery. Trees are seasonal — they're available while the lot is open and supplies last." },
      { h: 'Tree varieties', items: [
        'Noble fir — blue-green needles and stiff, layered branches that hold heavy ornaments; excellent needle retention and a mild scent',
        'Nordmann fir — glossy, deep-green, soft needles with excellent needle retention and very little fragrance (a good pick for scent-sensitive homes)',
        'Douglas fir — full, dense shape with soft needles and a sweet, classic Christmas scent; a budget-friendly favorite',
        'Tabletop Noble fir — a small Noble for tables, desks and apartments'] },
      { h: 'Add-ons', items: ['Flocking (white, pink, black or blue on trees 5 ft and up)', 'Tree stands — we can mount your tree', 'Water bowls'] },
      { h: 'Keep your tree fresh', items: [
        'Make a fresh straight cut about ½ inch off the trunk if the tree has been out of water for more than a few hours',
        'Put it in water right away and keep the stand full — check it every day, especially the first week',
        'Keep the tree away from heaters, fireplaces and vents',
        'Use plain water'] },
      { h: 'More seasonal offerings', p: "Seasonal merchandise, holiday gift ideas and community promotions — like the Christmas in DENA free tree giveaway with My TRIBE Rise — are announced here and on our homepage. Personalized ornaments and holiday gifts are available year-round from the Custom UV & 3D Prints store." }],
    faq: [
      { q: 'When is the tree lot open?', a: 'The lot opens in early December and runs while trees last. Order online any time it is open.' },
      { q: 'Do you ship Christmas trees?', a: 'No. Trees are local pickup in Altadena or local delivery only.' }],
    related: ['custom-uv-3d-prints', 'uv-printing', '3d-printing'],
    products: keep('seasonal')
  }
];

// carry over admin-edited SEO/colors for ids that already existed
for (const c of C) { const o = old[c.id]; if (o && o !== c) { if (!c.products.length && o.products && o.products.length) c.products = o.products; } }

D.categories = C;
D.site.inquiryEmail = D.site.inquiryEmail || 'nelsonfashionfactory@gmail.com';
D.site.heroText = 'Clothing, sportswear, hats, socks, accessories, music and speakers, custom screen printing, UV & 3D printing, and Christmas trees every December — serving Altadena since 1978.';
D.inquiry = Object.assign({}, D.inquiry, {
  title: 'Request an Item or Quote',
  intro: "Can't find it? Tell us what you're looking for — the item, brand, size, color or quantity — and Wayne will do his best to get it for you. For screen printing and custom UV/3D prints, attach your design for a free quote.",
  shopTitle: 'Everything We Offer',
  shopIntro: "Wayne's Fashion is a one-stop shop: clothing and essentials in the store, custom printing made to order, prints you can buy online, and Christmas trees in December. " + ASK,
  askLine: ASK
});
fs.writeFileSync(FILE, JSON.stringify(D, null, 2) + '\n');
console.log('Wrote', C.length, 'departments');
