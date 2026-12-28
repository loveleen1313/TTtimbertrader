// "हिन्दी" button on receipts and rent bills (not GST bills): shows the same paper in Hindi, and back.
// Only words change. Numbers, dates, customer names and addresses stay exactly as written.
// To add an item word: put it in WORDS below, small letters, one line per Hindi word.
(function () {
  const paper = document.querySelector('.receipt'), printBtn = document.getElementById('print-button');
  if (!paper || !printBtn) return;

  // Whole lines, exactly as on the paper
  const LINES = {
    'CHALLAN': 'चालान', 'QUOTATION': 'कोटेशन', 'SALE RECEIPT': 'बिक्री की रसीद', 'Final Bill': 'फाइनल बिल', 'Running Bill': 'चालू बिल',
    'T.T. TIMBER & SCAFFOLDING TRADERS': 'टी.टी. टिम्बर एंड स्कैफोल्डिंग ट्रेडर्स',
    "Deals In: Scaffolding,Construction machine's, Farma [Height 5ft,6ft,9ft,10ft] , Lift machine etc": 'हमारे यहाँ मिलता है: स्कैफोल्डिंग, कंस्ट्रक्शन मशीनें, फरमा [ऊंचाई 5, 6, 9, 10 फुट], लिफ्ट मशीन आदि',
    "Deals In: Scaffolding,Construction machine's , Farma , Monkey lift machine etc": 'हमारे यहाँ मिलता है: स्कैफोल्डिंग, कंस्ट्रक्शन मशीनें, फरमा, मंकी लिफ्ट मशीन आदि',
    "Deals In: Scaffolding, Construction machine's, Farma, Monkey lift machine etc": 'हमारे यहाँ मिलता है: स्कैफोल्डिंग, कंस्ट्रक्शन मशीनें, फरमा, मंकी लिफ्ट मशीन आदि',
    'Office : J-324 Adarsh Colony opp.Hanuman mandir, N.I.T Faridabad': 'ऑफिस : जे-324 आदर्श कॉलोनी, हनुमान मंदिर के सामने, एन.आई.टी. फरीदाबाद',
    'Office : J-324 Adarsh Colony opp. Hanuman mandir, N.I.T Faridabad': 'ऑफिस : जे-324 आदर्श कॉलोनी, हनुमान मंदिर के सामने, एन.आई.टी. फरीदाबाद',
    'Office Hours:': 'ऑफिस का समय:', 'Monday - Saturday: 8:30 AM - 6:00 PM': 'सोमवार से शनिवार: सुबह 8:30 से शाम 6:00 बजे तक', 'Sunday: 8:30 AM - 12:00 PM': 'रविवार: सुबह 8:30 से दोपहर 12:00 बजे तक',
    'FOR RENTAL ONLY': 'सिर्फ किराये के लिए', 'FOR SALE ONLY': 'सिर्फ बिक्री के लिए',
    'Description of material': 'सामान', 'Item Name': 'सामान', 'Quantity': 'संख्या', 'Unit Price': 'रेट', 'Rate': 'रेट', 'Total': 'कुल', 'Total:': 'कुल:',
    'Start date': 'कब से', 'End date': 'कब तक', 'Total days': 'कुल दिन', 'Sub Total:': 'जोड़:', 'Grand Total:': 'कुल जोड़:', 'Additional Charges :': 'अन्य खर्च :', 'Transport:': 'ट्रांसपोर्ट:',
    'Given by:': 'देने वाला:', 'Received by:': 'लेने वाला:', 'Driver:': 'ड्राइवर:', 'Total pieces:': 'कुल नग:', 'No items on this receipt': 'इस रसीद में कोई सामान नहीं है',
    'Red end date': 'लाल तारीख', '= item is still with the customer; rent is counted till today.': '= सामान अभी ग्राहक के पास है; किराया आज तक का जुड़ा है।',
    'Final Bill :': 'फाइनल बिल :', 'Advance / Security :': 'एडवांस / सिक्योरिटी :', 'TOTAL :': 'कुल :', 'Pending :': 'बाकी :', '(not received yet)': '(अभी नहीं मिला)', 'TOTAL Rent till date :': 'आज तक का कुल किराया :', 'N.I.L': 'कुछ नहीं',
    'No Pending Amount. All Settled': 'कुछ बाकी नहीं। पूरा हिसाब साफ।',
    'Terms & Conditions:': 'नियम और शर्तें:',
    'Items must be returned to the same godown they were taken from.': 'सामान जिस गोदाम से लिया है, उसी गोदाम में वापस करना होगा।',
    'Clients are responsible for any damage or loss.': 'सामान टूटने या खोने की जिम्मेदारी ग्राहक की होगी।',
    'Transport of items is the client’s responsibility.': 'सामान लाने और ले जाने की जिम्मेदारी ग्राहक की है।',
    'Late returns after 10:00 AM incur full-day rent.': 'सुबह 10:00 बजे के बाद सामान वापस करने पर पूरे दिन का किराया लगेगा।',
    'Receipt': 'रसीद', 'Receipt Date': 'रसीद की तारीख', 'Rent till today': 'आज तक का किराया', 'Advance': 'एडवांस', 'To pay': 'देना है', 'All receipts together': 'सभी रसीदों का कुल हिसाब',
    'For T.T. Timber Trader': 'टी.टी. टिम्बर ट्रेडर की ओर से', 'Auth signature': 'अधिकृत हस्ताक्षर',
  };
  // Labels at the start of a line, with a value after them that is not touched
  const LABELS = [
    [/^Customer's Name:/, 'ग्राहक का नाम:'], [/^Phone no:/, 'फोन नं:'], [/^Address:/, 'पता:'], [/^Serial no:/, 'रसीद नं:'],
    [/^Bill Date:/, 'बिल की तारीख:'], [/^Receipt Date:/, 'रसीद की तारीख:'], [/^Receipts:/, 'रसीदें:'], [/^Date:/, 'तारीख:'], [/^Issued By:/, 'किसने दिया:'], [/^Mob :/, 'मोबाइल :'], [/^Office Ph\.:/, 'ऑफिस फोन:'],
    [/^Security pending:/, 'सिक्योरिटी बाकी:'], [/^Security\/Advance:/, 'सिक्योरिटी / एडवांस:'], [/^Amount Payable \(after Advance\):/, 'देने वाली रकम (एडवांस काटकर):'], [/^Refundable Balance to Customer:/, 'ग्राहक को वापस मिलेगा:'],
  ];
  const DATES = {
    Mon: 'सोम', Tue: 'मंगल', Wed: 'बुध', Thu: 'गुरु', Fri: 'शुक्र', Sat: 'शनि', Sun: 'रवि',
    Jan: 'जनवरी', Feb: 'फरवरी', Mar: 'मार्च', Apr: 'अप्रैल', May: 'मई', Jun: 'जून', Jul: 'जुलाई', Aug: 'अगस्त', Sep: 'सितंबर', Sept: 'सितंबर', Oct: 'अक्टूबर', Nov: 'नवंबर', Dec: 'दिसंबर',
  };
  // Hindi word: every way it is written on the receipts
  const WORDS = {
    'फुट': 'ft feet', 'इंच': 'inch inh', 'किलो': 'kg kgs', 'सेट': 'set sets', 'दिन': 'day days',
    'सीढ़ी': 'stair stairs', 'सिंगल': 'single', 'डबल': 'double doble dauble', 'चाली': 'chali challi', 'लकड़ी': 'wood wooden woodern woden', 'स्टील': 'steel',
    'एल्युमिनियम': 'aluminium alluminium allummium alliminium alluminum', 'बांस': 'bamboo bambo bammboo baboo baas bas', 'बल्ली': 'balli balii ballii ballli', 'बल्ला': 'balla',
    'रस्सी': 'rope roope', 'मशीन': 'machine macine', 'कटिंग': 'cutting', 'पत्थर': 'stone', 'पेड़': 'tree', 'छत': 'roof', 'दीवार': 'wall', 'फर्श': 'floor',
    'डिमोलिशन': 'demolition demolision', 'ब्रेकर': 'breaker', 'दुरमट': 'durmat duarmat duramt durmut', 'प्लेट': 'plate plat', 'घोड़ी': 'ghodi', 'कस्सी': 'kassi kaassi kasi',
    'तसला': 'tasla', 'फरमा': 'farma frma farme', 'ग्राइंडर': 'grinder grnder ginder', 'पट्टी': 'pattie patti petti patte', 'छन्ना': 'channa', 'छन्नी': 'channi chani',
    'हथौड़ा': 'hammer hamer hammmer', 'हथौड़ी': 'hathodi', 'हैमर': 'hammering hammereing', 'झूला': 'zulla zullu zilla jhula', 'जैक': 'jack', 'तख्ता': 'plank planks palnk', 'हैंड': 'hand', 'प्रॉप': 'prop',
    'बॉटम': 'bottom buttom battom', 'गैंती': 'gathi gethi geteti', 'पीओपी': 'pop', 'इलेक्ट्रिक': 'electric', 'वाइब्रेटर': 'vibrator', 'पेट्रोल': 'petrol', 'डीजल': 'diesel desel',
    'कंप्रेसर': 'compressor compressure compressur comressor compesor', 'गन': 'gun', 'छैनी': 'chenni cheni chesel chesal jheni', 'लाठी': 'lathi latthi lathii', 'ड्रिल': 'drill', 'मिक्सचर': 'mixture', 'मिक्सिंग': 'mixing', 'घन': 'ghan',
    'हाफ': 'half', 'फुल': 'full', 'ड्रम': 'drum', 'लेजर': 'ledger', 'कपलॉक': 'cuplock', 'स्कैफोल्डिंग': 'scaffolding scaffoliding', 'प्लाई': 'ply', 'अंतिम': 'last antim', 'यात्रा': 'journey yatra', 'बैग': 'bag', 'बेल्ट': 'belt', 'सेफ्टी': 'safety safty',
    'ऊंचाई': 'height', 'दस्ता': 'dasta daste', 'सब्बल': 'sabal sambal', 'कुल्हाड़ी': 'kulhadi kuladhi', 'पूरा': 'complete', 'आरी': 'saw', 'पिन': 'pin ppin', 'छोटा': 'small', 'बड़ा': 'big', 'कॉम्पैक्टर': 'compactor', 'गमबूट': 'gumboot', 'बॉडी': 'body',
    'कंक्रीट': 'concrete', 'मंकी': 'monkey', 'क्रेन': 'crane', 'करनी': 'karni kanni kani', 'ब्लेड': 'blade balde blad', 'पंजी': 'panji', 'कोर': 'core cor', 'व्हील': 'wheel', 'फंटी': 'fanti fanthi fantti fanthe', 'इम्पैक्ट': 'impact',
    'बेलचा': 'belcha balcha', 'फावड़ा': 'fafda', 'बसूली': 'vasuli basuli vassuli vasoli babuli', 'चाबी': 'key chabi', 'पाना': 'spaner spanner', 'वेल्डिंग': 'welding weilding wielding', 'चॉपर': 'chopper', 'बेस': 'base', 'पानी': 'water', 'हिल्टी': 'hilti hlti', 'डाई': 'die', 'चेन': 'chain', 'मोटर': 'motor',
    'रबिंग': 'rubbing', 'फट्टे': 'fatte', 'बिट': 'bit bitt', 'जॉइंट': 'joint', 'ट्राइमिक्स': 'trimix', 'बिना': 'without', 'ट्रॉली': 'trolley', 'गुटका': 'gutka', 'पाइप': 'pipe', 'राउंड': 'round', 'बोर्ड': 'board bord', 'नट': 'nut', 'बोल्ट': 'bolt', 'नट-बोल्ट': 'nutbolt',
    'पंप': 'pump', 'पुली': 'pulley puli pulli', 'मैन': 'man', 'स्पाइडर': 'spider', 'सीमेंट': 'cement', 'पेंट': 'paint', 'शटरिंग': 'shuttering shuttring', 'हुक': 'hook huk', 'हेलमेट': 'helmet helmat', 'पंखा': 'fan', 'रिंग': 'ring', 'क्लैंप': 'clamp', 'प्लास्टर': 'pluster pluter plaster',
    'सुतली': 'sutli siutali', 'लाइट': 'light', 'एलईडी': 'led', 'साइड': 'side', 'एक्स्ट्रा': 'extra', 'और': 'and', 'बिक्री': 'sale', 'नया': 'new', 'पुराना': 'old',
    'ऑटो': 'auto', 'रिक्शा': 'ricshaw rickshaw', 'ट्रैक्टर': 'tractor', 'बुलेरो': 'bulero bolero', 'बुग्गी': 'buggi', 'ट्रांसपोर्ट': 'transport', 'लेबर': 'labour laboure', 'बाकी': 'due', 'जाना': 'up', 'आना': 'down dowwn', 'फिटिंग': 'fitting', 'खुलाई': 'removing', 'लोडिंग': 'loading', 'अनलोडिंग': 'unloading',
    'नकद': 'cash', 'मरम्मत': 'repair repairing', 'चार्ज': 'charge charges', 'किराया': 'rent rental', 'काम': 'work', 'दोनों': 'both', 'खुद': 'self', 'कम': 'short',
  };
  const WORD = {};
  Object.entries(WORDS).forEach(([hi, en]) => en.split(' ').forEach(w => { WORD[w] = hi; }));

  const words = t => t.replace(/[A-Za-z]+/g, w => WORD[w.toLowerCase()] || w);
  function item(t) {
    return words(t
      .replace(/^Additional charges\s*:/i, 'अन्य खर्च:').replace(/^Included\s*:/, 'शामिल:')
      .replace(/^(Scaffolding .*) Extension$/, '$1 (आगे के दिन)')
      .replace(/Rs\s*([\d.,]+) for (\d+) days then Rs\s*([\d.,]+) per day/, '₹$1 में $2 दिन, फिर ₹$3 रोज')
      .replace(/Rs\s*([\d.,]+) per day/, '₹$1 रोज')
      .replace(/\bRs\s*(?=[\d-])/g, '₹')
      .replace(/ back to customer$/, ' ग्राहक को वापस').replace(/\(not received yet\)$/, '(अभी नहीं मिला)').replace(/No's/g, 'नग')
      .replace(/\bWheel jack\b/i, 'व्हील जैक').replace(/\bBase jack\b/i, 'बेस जैक').replace(/\bM\/C\b/gi, 'मशीन').replace(/\bCut Off\b/i, 'कट ऑफ').replace(/\bNut bolt\b/i, 'नट-बोल्ट')
      .replace(/\bwith ([A-Za-z][A-Za-z ]*[A-Za-z]|[A-Za-z])/i, '$1 सहित'));   // "Compressor With Gun"
  }

  const ONES = ('शून्य एक दो तीन चार पांच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस ' +
    'बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस ' +
    'चालीस इकतालीस बयालीस तैंतालीस चौवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरेपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ ' +
    'साठ इकसठ बासठ तिरेसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उनासी ' +
    'अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे').split(' ');
  function amount(n) {
    n = Math.round(Math.abs(Number(n) || 0));
    if (!n) return 'शून्य रुपये';
    const out = [];
    [[10000000, 'करोड़'], [100000, 'लाख'], [1000, 'हजार'], [100, 'सौ']].forEach(([v, w]) => { const q = Math.floor(n / v); if (q) { out.push((ONES[q] || q) + ' ' + w); n %= v; } });
    if (n) out.push(ONES[n]);
    return out.join(' ') + ' रुपये मात्र';
  }

  function hindi(node) {
    const el = node.parentElement, raw = node.nodeValue, t = raw.replace(/\s+/g, ' ').trim();
    if (!t) return raw;
    const pad = s => (/^\s/.test(raw) ? ' ' : '') + s + (/\s$/.test(raw) ? ' ' : '');
    if (el.id === 'result') return amount(el.dataset.amount);
    if (LINES[t]) return pad(LINES[t]);
    const label = LABELS.find(([re]) => re.test(t));
    if (label) {
      const rest = t.replace(label[0], '');
      return pad(label[1] + (/Date/.test(label[0].source) ? rest.replace(/[A-Za-z]+/g, w => DATES[w] || w) : rest));
    }
    if (el.closest('.serialinfo')) return raw.replace(/\b[A-Z][a-z]{2,3}\b/g, w => DATES[w] || w);
    if (el.closest('.info, .as-is')) return raw;                    // customer's name, phone, address
    return pad(item(t));
  }

  const english = new Map();   // text on the paper → how it was in English
  let on = false;
  function show() {
    const skip = n => n.parentElement.closest('script,style');
    const walk = document.createTreeWalker(paper, NodeFilter.SHOW_TEXT), nodes = [];
    while (walk.nextNode()) if (!skip(walk.currentNode)) nodes.push(walk.currentNode);
    nodes.forEach(n => {
      if (on && !english.has(n)) { const e = n.nodeValue; english.set(n, e); n.nodeValue = hindi(n); }
      else if (!on && english.has(n)) n.nodeValue = english.get(n);
    });
    if (!on) english.clear();
    paper.lang = on ? 'hi' : 'en';
    btn.textContent = on ? 'English' : 'हिन्दी';
    btn.title = on ? 'Show in English' : 'Show in Hindi';
  }
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'hindi-button'; btn.className = 'styled-button'; btn.style.fontWeight = 'bold';
  btn.addEventListener('click', () => { on = !on; show(); });
  printBtn.after(btn);
  document.addEventListener('bill-changed', () => { if (on) show(); });   // Final Bill / Running Bill switch
  show();
})();
