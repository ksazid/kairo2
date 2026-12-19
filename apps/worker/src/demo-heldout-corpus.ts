/**
 * Held-out real-fetched shadow corpus, 2026-12-19.
 * 15 brands never used in prior fresh proofs: Malta + UAE + India,
 * one per demo sector each. Title/category/offerings/longAudience are
 * verbatim or near-verbatim excerpts fetched from the official site
 * (browser.open 2026-12-19 ~07:10 UTC), except The Centurion Hotel
 * whose page fetch failed — its excerpts are from the search-result
 * snippet of the official site, noted in `source`.
 * `signal` = brand name/domain alone carries a hotel/restaurant/
 * real-estate signal, so a bot-blocked site must still suggest the
 * right sector. Clinics/fitness have no name/domain signal by design;
 * for them the blocked check is "never a wrong sector".
 */
export interface HeldoutBrand {
  geo: "Malta" | "UAE" | "India";
  sector: string;
  name: string;
  url: string;
  title: string;
  category: string;
  offerings: string;
  offer: string;
  longAudience: string;
  signal: boolean;
  source: string;
}

export const HELDOUT: HeldoutBrand[] = [
  // ---- Malta ----
  { geo: "Malta", sector: "clinics", name: "Camilleri Dental Medical Clinic",
    url: "https://camillericlinic.com.mt/",
    title: "Camilleri Dental Medical Clinic | Comprehensive Family Health and Wellness",
    category: "Dental and medical services under one roof",
    offerings: "Orthodontists, paediatric dentist, endodontists, oral surgeon, implant surgeon, general dental practitioners and family doctors",
    offer: "Dental and medical services",
    longAudience: "Welcome to Camilleri Dental Medical clinic, where cutting-edge technology and compassionate care converge for your dental and medical needs",
    signal: false, source: "official site fetched" },
  { geo: "Malta", sector: "hotels-experiences", name: "Tritoni Valletta Boutique Hotel",
    url: "https://www.tritonihotel.com/",
    title: "Tritoni Valletta Boutique Hotel - Tritoni Lifestyle Hotels",
    category: "Boutique hotel in Floriana, at the gateway to Valletta",
    offerings: "Deluxe Double Room, Deluxe Double Balcony, King Room, Penthouse, Queen Room and Standard Double Room",
    offer: "Boutique hotel rooms in Floriana",
    longAudience: "A boutique stay in Floriana, at the gateway to Valletta, discover local life, unwind, and feel at home with Tritoni",
    signal: true, source: "official site fetched" },
  { geo: "Malta", sector: "hospitality", name: "one80",
    url: "http://one80.com.mt/",
    title: "one80 Restaurants",
    category: "Restaurants and bars across Malta and Gozo",
    offerings: "Italian-inspired all day dining, seasonal dishes, curated wines and crafted cocktails",
    offer: "Seasonal dining menus",
    longAudience: "With five pioneering restaurants and bars across distinctive locations in Malta and Gozo, one80 offers truly unforgettable dining experiences in both style and substance",
    signal: false, source: "official site fetched" },
  { geo: "Malta", sector: "real-estate", name: "Christie's International Real Estate Malta",
    url: "https://christiesrealestatemalta.com/property-for-sale-in-malta",
    title: "Property for Sale in Malta",
    category: "Luxury real estate agency",
    offerings: "Properties for sale in Malta, historic townhouses, seafront apartments, penthouses, private villas and farmhouses",
    offer: "Luxury properties for sale in Malta",
    longAudience: "As a leading luxury real estate agency, we present a curated selection of Malta's most desirable properties for sale",
    signal: true, source: "official site fetched" },
  { geo: "Malta", sector: "fitness-coaching", name: "Warehouse Fitness Studio",
    url: "https://www.wfs.com.mt/memberships",
    title: "Gym Memberships Malta | Warehouse Fitness Studio",
    category: "Functional fitness and hybrid training gym",
    offerings: "Open gym, unlimited coached classes, class passes, student membership and free trial",
    offer: "Gym memberships and classes",
    longAudience: "Malta's home of functional fitness and hybrid training, four locations, Technogym-equipped floors and qualified coaches",
    signal: false, source: "official site fetched" },
  // ---- UAE ----
  { geo: "UAE", sector: "clinics", name: "Precision Dental Clinic",
    url: "http://www.precisiondental.ae/",
    title: "Dentist Dubai UAE - Family Dental Care | Precision Dental Clinic - Dubai",
    category: "Family dental clinic in downtown Dubai",
    offerings: "Dental cleanings, fillings, root canal therapy, dental implants, teeth whitening, veneers and braces",
    offer: "Family dental care",
    longAudience: "Dentists for all your family's oral health needs in downtown Dubai, UAE, providing exceptional dental care while ensuring you are comfortable",
    signal: false, source: "official site fetched" },
  { geo: "UAE", sector: "hotels-experiences", name: "Arabian Courtyard Hotel & Spa",
    url: "https://www.arabiancourtyard.com/",
    title: "ARABIAN COURTYARD HOTEL & SPA Official Website",
    category: "4-star boutique hotel in Dubai opposite Dubai Museum",
    offerings: "172 furnished rooms, executive rooms, suites, family rooms, swimming pool and wellness spa",
    offer: "Hotel rooms and suites in Bur Dubai",
    longAudience: "A combination of warm Dubai hospitality and state-of-the-art amenities designed to cater to both tourists and business travelers' needs",
    signal: true, source: "official site fetched" },
  { geo: "UAE", sector: "hospitality", name: "Gazebo",
    url: "https://www.gazebo.ae/menu/",
    title: "Gazebo Menu – Gazebo Restaurant",
    category: "Indian restaurant menu",
    offerings: "Kabab, charcoal grill, biryani, salads, samosa platter and royal falooda",
    offer: "Indian restaurant dining menu",
    longAudience: "A concoction made of milk, rose syrup and vermicelli, served in a tall glass topped with a scoop of vanilla ice cream",
    signal: false, source: "official site fetched" },
  { geo: "UAE", sector: "real-estate", name: "Sky View Real Estate",
    url: "https://skyviewdubai.com/",
    title: "Sky View Dubai - Your Dream Home Awaits",
    category: "RERA-registered real estate brokerage in Dubai",
    offerings: "Apartments, villas and off-plan homes, property management, mortgage advisory and investment consultancy",
    offer: "Dubai property sales and rentals",
    longAudience: "Sky View Real Estate Brokers has guided buyers, sellers, landlords and investors through the Dubai market since 2005",
    signal: true, source: "official site fetched" },
  { geo: "UAE", sector: "fitness-coaching", name: "Fly High Fitness",
    url: "https://www.flyhighfitness.org/adult-membership/",
    title: "Premium Gym in Dubai Investment Park",
    category: "Premium gym and fitness centre in Dubai Investment Park",
    offerings: "Main gym floor, studio group exercises, martial arts, adult gymnastics, hybrid training and personal training",
    offer: "Gym memberships and group classes",
    longAudience: "Technogym equipment, a full recovery suite and 70,000 sq ft of training space in Dubai Investment Park",
    signal: false, source: "official site fetched" },
  // ---- India ----
  { geo: "India", sector: "clinics", name: "Braces & Faces Superspeciality Dental Care",
    url: "https://drshubhangiorthodontist.in/",
    title: "Braces & Faces Superspeciality Dental Clinic",
    category: "Superspeciality dental clinic in Pimple Saudagar, Pune",
    offerings: "Dental implants, orthodontics, Invisalign, root canal treatment, oral surgery and smile makeovers",
    offer: "Dental implants and orthodontics",
    longAudience: "We provide dental implants to smile makeovers to Invisalign, with all the modern technology such as 3D intra oral scans under one convenient location",
    signal: false, source: "official site fetched" },
  { geo: "India", sector: "hotels-experiences", name: "The Centurion Hotel",
    url: "https://www.thecenturionhotel.com/",
    title: "The Centurion Hotel, Pune",
    category: "Boutique hotel in Shivajinagar, Pune",
    offerings: "54 rooms, executive rooms, deluxe rooms, suite rooms and multicuisine restaurant",
    offer: "Boutique hotel rooms in Pune",
    longAudience: "We are a boutique hotel situated in the heart of the city, excelling in service standards and offering an international experience to its guests",
    signal: true, source: "official-site search snippet; page fetch failed 2026-12-19" },
  { geo: "India", sector: "hospitality", name: "Maurya Pure Veg",
    url: "https://www.mauryaveg.in/menu",
    title: "Pure Vegetarian Menu | Maurya Pure Veg Kondhwa Pune",
    category: "Pure veg restaurant in Kondhwa, Pune",
    offerings: "Main course, paneer dishes, thali, biryani, breads and chef specialties",
    offer: "Pure vegetarian restaurant menu",
    longAudience: "Maurya Special Thali with three gravy sabji, roti, dal, rice, papad, pickle, sweet and buttermilk served daily",
    signal: false, source: "official site fetched; category from site Business field" },
  { geo: "India", sector: "real-estate", name: "Vision Realty",
    url: "https://www.visionrealty.co.in/vision-realty-pune-trusted-real-estate-company-for-properties-in-pune/",
    title: "Vision Realty Pune | Trusted Real Estate Company in Pune",
    category: "Real estate company in Undri, Pune",
    offerings: "Buy, sell and rent homes, resale flats, commercial spaces and plots",
    offer: "Homes for sale and rent in Pune",
    longAudience: "Vision Realty is a real estate company based in Undri, Pune, helping people buy, sell and rent homes in Undri and NIBM",
    signal: true, source: "official site fetched" },
  { geo: "India", sector: "fitness-coaching", name: "Valeosis Fitness Club",
    url: "https://valeosisfitnessclub.com/",
    title: "Valeosis Fitness Club | Gym in Karve Nagar, Pune",
    category: "Gym and fitness club in Karve Nagar, Pune",
    offerings: "Strength training, cardio, group fitness, yoga, steam and personal trainer plans",
    offer: "Gym memberships and group classes",
    longAudience: "Every plan includes strength training, cardio, group activities, steam, hot and cold showers, fitness programming appointments and sports nutrition guidance",
    signal: false, source: "official site fetched" },
];
