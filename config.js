// The only file you need to edit to connect your Google Sheet.
// For each line, open that tab in Google Sheets, copy the address from the
// browser bar, and paste it between the quotes. The sheet must be shared as
// "Anyone with the link: Viewer". Leave a line empty to use the saved copy in /data.
export default {
  sheets: {
    // Filled by n8n from the Exclusive tab. Never put the costing sheet's link here: visitors can read this file.
    creators: 'https://docs.google.com/spreadsheets/d/1_cvUtNk7ZnPrmtdct0Mkbwys88i5wZVHNbLRhcSZkIE/edit?gid=0#gid=0',
    caseStudies: '',
    brands: '',
    numbers: '',
  },

  // Where brand enquiries go.
  email: 'contact@madify.in',
  // Where job and internship applications go.
  hrEmail: 'hr@madify.in',
  phone: '+91 86389 24116',
  whatsapp: '918638924116',
  // Optional: the web app link from extras/Enquiries.gs. Saves each enquiry to a private sheet.
  enquiryEndpoint: '',

  // Creators whose photos are used large, in this order: the first 14 move across the homepage, the rest sit beside page headings.
  // Use the last part of each creator's page address. Anyone who leaves your sheet is skipped and someone else fills in.
  lead: ['celesti.bairagey', 'gepe_lina', 'gaurav._022', 'sushitrawangkhem1', 'rosangpuii_ralte', 'sukanyaboruah99', 'neha_nageswari_official', '_xorem_tamang_', 'tanyakhannaa', 'debashree.gogoi', 'aastha.spark', 'gracy__thapa01', 'kisu_07_5', 'shreya_r_pathak_1723',
    'therichachetry', '_____kuhi_____p', 'pari.rao', 'call_me_maphui_mona', 'archanaa.verma196', 'arpanakanwarvideo88', 'mishprimadonna', 'raginikaushik_', 'throughmypinkwindow', 'susmita_sapam_mangang', 'neha_daas_here', 'moonkovers', 'iritu_', 'niharika_chhetri_04', 'kakuma_chorkhyofficial',
    // Next up in "Cast your campaign".
    'ankitta.a', 'the_angel_matu_', 'bhaswatii24_', 'shin_chann__', 'anki_unscripted', 'libe_ezung', 'parishmita_sharma_', 'samarine_wankhar_sohtun'],

  // Brand videos shown on the homepage, under #wearemadify. One per line: @handle then the link.
  // The brand and views come from data/creator-extras.csv. Pick creators who aren't among the first 14 in `lead`, so faces don't repeat.
  // Anyone no longer in your creator sheet is skipped.
  tagged: `@pragyasharma12_ https://www.instagram.com/reel/DXy4Ksay9eI/
    @raginikaushik_ https://youtu.be/rJD8bz0SQno
    @challamiwaka https://youtu.be/jbWNJ4KULWk
    @vaibhavi_bora https://www.instagram.com/reel/DgtuLMWyqDF/
    @parbinsultana7 https://www.instagram.com/reel/DPtp7mPieYc/
    @divyaranibasumatary https://www.instagram.com/reel/DZzFoCgSjlL/`,

  // The office, as it appears on your Google Maps listing. If you move, change the address and the map search.
  address: '2nd Floor, Oasis Commercial Complex, 2B Dr B Baruah Road, opposite Landmark Hotel, Ulubari, Guwahati, Assam 781007',
  // Opens your Google Maps listing.
  mapLink: 'https://www.google.com/maps?cid=12713394187219976620',
  mapSearch: 'Madify, Oasis Commercial Complex, Ulubari, Guwahati',

  brandForm: 'https://docs.google.com/forms/d/e/1FAIpQLSdCdJ6JYrLPb-rO4CVQd1XqSuUOKdUIZy6E8FhiRdig8g4zRQ/viewform',
  creatorForm: 'https://joinascreator.madify.in',
  instagram: 'https://www.instagram.com/madify.official/',
  linkedin: 'https://www.linkedin.com/company/madify/',
  site: 'https://madify.in',
};
