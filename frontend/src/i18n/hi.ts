// English text is the key. Anything missing here simply shows in English.
export const hi: Record<string, string> = {
  // navigation
  'Dashboard': 'डैशबोर्ड', 'Overview': 'अवलोकन', 'Properties': 'प्रॉपर्टी', 'Tenants': 'किराएदार', 'Rent': 'किराया', 'Electricity': 'बिजली', 'Deposits': 'जमा राशि',
  'Complaints': 'शिकायतें', 'Visitors': 'आगंतुक', 'Leave': 'छुट्टी', 'Food': 'भोजन', 'Staff': 'स्टाफ', 'Expenses': 'खर्च', 'Enquiries': 'पूछताछ', 'Reports': 'रिपोर्ट',
  'Notifications': 'सूचनाएँ', 'Subscription': 'सदस्यता', 'Account': 'खाता', 'Owners': 'मालिक', 'Plans': 'प्लान', 'Managers': 'मैनेजर', 'My stay': 'मेरा निवास', 'My rent': 'मेरा किराया',
  'Deposit': 'जमा राशि', 'Meals': 'भोजन', 'Find a PG': 'पीजी खोजें', 'List your PG': 'अपना पीजी जोड़ें', 'Attendance': 'उपस्थिति',
  // auth
  'Sign in': 'साइन इन', 'Sign out': 'साइन आउट', 'Email': 'ईमेल', 'Password': 'पासवर्ड', 'Create an account': 'खाता बनाएँ', 'Forgot password?': 'पासवर्ड भूल गए?',
  'Reset your password': 'पासवर्ड रीसेट करें', 'Send reset link': 'रीसेट लिंक भेजें', 'New password': 'नया पासवर्ड', 'Current password': 'वर्तमान पासवर्ड', 'Change password': 'पासवर्ड बदलें',
  'Update password': 'पासवर्ड अपडेट करें', 'Back to sign in': 'साइन इन पर वापस', 'Create an owner account': 'मालिक खाता बनाएँ', 'Full name': 'पूरा नाम', 'Create account': 'खाता बनाएँ',
  'Every bed filled. Every rupee accounted for.': 'हर बिस्तर भरा। हर रुपये का हिसाब।', 'Language': 'भाषा',
  // common actions
  'Save': 'सहेजें', 'Cancel': 'रद्द करें', 'Edit': 'संपादित करें', 'Delete': 'हटाएँ', 'View': 'देखें', 'Add': 'जोड़ें', 'Done': 'हो गया', 'Close': 'बंद करें', 'Search': 'खोजें',
  'Previous': 'पिछला', 'Next': 'अगला', 'Download': 'डाउनलोड', 'Upload': 'अपलोड', 'Approve': 'स्वीकृत करें', 'Reject': 'अस्वीकार करें', 'Update': 'अपडेट करें', 'Mark all read': 'सब पढ़ा हुआ करें',
  // headings and descriptions
  'Welcome': 'स्वागत है', 'Platform overview': 'प्लेटफ़ॉर्म अवलोकन', 'Live numbers from your properties.': 'आपकी प्रॉपर्टी के ताज़ा आँकड़े।',
  'Properties, rooms and beds you can access.': 'आपके पास उपलब्ध प्रॉपर्टी, कमरे और बिस्तर।', 'Rooms': 'कमरे', 'Add property': 'प्रॉपर्टी जोड़ें', 'Add room': 'कमरा जोड़ें',
  'Add tenant': 'किराएदार जोड़ें', 'Add expense': 'खर्च जोड़ें', 'Add staff': 'स्टाफ जोड़ें', 'Add meter': 'मीटर जोड़ें', 'Add manager': 'मैनेजर जोड़ें', 'Add owner': 'मालिक जोड़ें',
  'Register tenants, move beds, store KYC and check them out.': 'किराएदार पंजीकृत करें, बिस्तर बदलें, केवाईसी रखें और चेक-आउट करें।', 'Move bed': 'बिस्तर बदलें', 'Check out': 'चेक-आउट',
  'Generate monthly invoices and record payments.': 'मासिक बिल बनाएँ और भुगतान दर्ज करें।', 'Record payment': 'भुगतान दर्ज करें', 'Your invoices and payment history.': 'आपके बिल और भुगतान का इतिहास।',
  'Meters, readings and bills.': 'मीटर, रीडिंग और बिल।', 'Your electricity bills.': 'आपके बिजली के बिल।', 'Record reading': 'रीडिंग दर्ज करें', 'Bill calculator': 'बिल कैलकुलेटर',
  'Security deposits are a liability you hold, not income.': 'सिक्योरिटी डिपॉज़िट आपकी देनदारी है, आय नहीं।', 'My deposit': 'मेरी जमा राशि', 'Ledger': 'खाता बही', 'Add entry': 'प्रविष्टि जोड़ें',
  'Report a problem and follow its progress.': 'समस्या बताएँ और प्रगति देखें।', 'Assign staff and update progress.': 'स्टाफ को सौंपें और प्रगति अपडेट करें।', 'New complaint': 'नई शिकायत',
  'Tell the front desk who is coming.': 'रिसेप्शन को बताएँ कि कौन आ रहा है।', 'Approve and log visitors.': 'आगंतुकों को स्वीकृत करें और दर्ज करें।', 'Expect a visitor': 'आगंतुक की सूचना दें',
  'Tell us when you will be away.': 'बताएँ कि आप कब बाहर रहेंगे।', 'Request leave': 'छुट्टी माँगें', 'Food and mess': 'भोजन और मेस', 'See the menu and book your meals.': 'मेन्यू देखें और भोजन बुक करें।',
  'Everything you spend to run the property.': 'प्रॉपर्टी चलाने पर आपका सारा खर्च।', 'Cooks, cleaners, guards and their salaries.': 'रसोइये, सफाईकर्मी, गार्ड और उनका वेतन।', 'Pay salary': 'वेतन दें',
  'Download Excel or CSV files for your accountant.': 'अपने अकाउंटेंट के लिए एक्सेल या सीएसवी फ़ाइल डाउनलोड करें।', 'Booking enquiries': 'बुकिंग पूछताछ',
  'Your plan, limits and billing.': 'आपका प्लान, सीमाएँ और बिलिंग।', 'Current plan': 'वर्तमान प्लान', 'Payment history': 'भुगतान इतिहास', 'Delivery log': 'डिलीवरी लॉग',
  'Add managers, choose their properties and what they may use.': 'मैनेजर जोड़ें, उनकी प्रॉपर्टी और अनुमतियाँ चुनें।', 'Approve, suspend and create PG owner accounts.': 'पीजी मालिकों के खाते स्वीकृत, निलंबित और बनाएँ।',
  // stat labels
  'Occupancy': 'ऑक्यूपेंसी', 'Available / reserved beds': 'खाली / आरक्षित बिस्तर', 'Rent billed this month': 'इस माह का बिल्ड किराया', 'Rent collected (cash)': 'वसूला गया किराया (नकद)',
  'Electricity collected': 'वसूली गई बिजली', 'Expenses this month': 'इस माह का खर्च', 'Net operating income': 'शुद्ध परिचालन आय', 'Rent receivable': 'बकाया किराया', 'Electricity receivable': 'बकाया बिजली',
  'Overdue rent': 'अतिदेय किराया', 'Deposits held (liability)': 'रखी गई जमा राशि (देनदारी)', 'Active tenants': 'सक्रिय किराएदार', 'Open complaints': 'खुली शिकायतें', 'New enquiries': 'नई पूछताछ',
  'Pending rent': 'बकाया किराया', 'Next due date': 'अगली देय तिथि', 'Monthly rent': 'मासिक किराया', 'Electricity due': 'बिजली बकाया', 'Deposit held for you': 'आपकी रखी जमा राशि', 'Recent payments': 'हाल के भुगतान',
  'Active owners': 'सक्रिय मालिक', 'Waiting for approval': 'स्वीकृति की प्रतीक्षा में', 'Suspended': 'निलंबित', 'Agreed': 'तय', 'Collected': 'वसूला', 'Deducted': 'काटा गया', 'Held now': 'अभी रखा है',
  // statuses and enums
  'Paid': 'चुकाया', 'Unpaid': 'बकाया', 'Partly paid': 'आंशिक भुगतान', 'Overdue': 'अतिदेय', 'Cancelled': 'रद्द', 'Active': 'सक्रिय', 'Pending': 'लंबित', 'Available': 'उपलब्ध', 'Occupied': 'भरा हुआ',
  'Reserved': 'आरक्षित', 'Maintenance': 'मरम्मत', 'Blocked': 'बंद', 'Notice period': 'नोटिस अवधि', 'Checked out': 'चेक-आउट', 'Open': 'खुला', 'Assigned': 'सौंपा गया', 'In progress': 'प्रगति में',
  'Resolved': 'हल हुआ', 'Rejected': 'अस्वीकृत', 'Approved': 'स्वीकृत', 'Checked in': 'चेक-इन', 'Cash': 'नकद', 'Upi': 'यूपीआई', 'Bank transfer': 'बैंक ट्रांसफर',
  'Breakfast': 'नाश्ता', 'Lunch': 'दोपहर का भोजन', 'Dinner': 'रात का खाना', 'Plumbing': 'प्लंबिंग', 'Wifi': 'वाई-फ़ाई', 'Furniture': 'फ़र्नीचर', 'Cleaning': 'सफाई', 'Other': 'अन्य',
  'Present': 'उपस्थित', 'Absent': 'अनुपस्थित', 'Half day': 'आधा दिन', 'Veg': 'शाकाहारी', 'Non-veg': 'मांसाहारी', 'Late fee': 'विलंब शुल्क', 'Discount': 'छूट',
  // empty states and messages
  'No properties yet': 'अभी कोई प्रॉपर्टी नहीं', 'No tenants found': 'कोई किराएदार नहीं मिला', 'No invoices found': 'कोई बिल नहीं मिला', 'No complaints': 'कोई शिकायत नहीं', 'No visitors yet': 'अभी कोई आगंतुक नहीं',
  'No leave requests': 'कोई छुट्टी अनुरोध नहीं', 'No staff yet': 'अभी कोई स्टाफ नहीं', 'No expenses this month': 'इस माह कोई खर्च नहीं', 'Nothing yet': 'अभी कुछ नहीं', 'No payments yet': 'अभी कोई भुगतान नहीं',
  'No stay found': 'कोई निवास नहीं मिला', 'No managers yet': 'अभी कोई मैनेजर नहीं', 'Loading': 'लोड हो रहा है',
  // form labels
  'Property name': 'प्रॉपर्टी का नाम', 'Address': 'पता', 'City': 'शहर', 'State': 'राज्य', 'PIN code': 'पिन कोड', 'Contact phone': 'संपर्क फ़ोन', 'Room number': 'कमरा नंबर', 'Type': 'प्रकार',
  'Mobile': 'मोबाइल', 'Joining date': 'जॉइनिंग तिथि', 'Property': 'प्रॉपर्टी', 'Bed': 'बिस्तर', 'Amount (₹)': 'राशि (₹)', 'Method': 'तरीका', 'Date': 'तारीख', 'Category': 'श्रेणी', 'Note': 'टिप्पणी',
  'Name': 'नाम', 'Phone': 'फ़ोन', 'Role': 'भूमिका', 'Title': 'शीर्षक', 'Reason': 'कारण', 'Month': 'माह', 'Status': 'स्थिति', 'Priority': 'प्राथमिकता', 'Message (optional)': 'संदेश (वैकल्पिक)',
  'Amenities (comma separated)': 'सुविधाएँ (कॉमा से अलग)', 'Late fee after due date (₹, 0 = off)': 'देय तिथि के बाद विलंब शुल्क (₹, 0 = बंद)', 'Mess price per meal (₹)': 'प्रति भोजन मेस मूल्य (₹)',
  'Show on public website': 'सार्वजनिक वेबसाइट पर दिखाएँ', 'Features this manager can use': 'इस मैनेजर के उपयोग की सुविधाएँ', 'Properties this manager can see': 'इस मैनेजर को दिखने वाली प्रॉपर्टी',
  // public site
  'Find a PG you will actually like living in.': 'ऐसा पीजी खोजें जहाँ रहना आपको सच में पसंद आए।', 'Available now': 'अभी उपलब्ध', 'Send an enquiry': 'पूछताछ भेजें', 'Send enquiry': 'पूछताछ भेजें',
  'Rooms and pricing': 'कमरे और कीमत', 'Your name': 'आपका नाम', 'Move-in date': 'आने की तारीख', 'PGs and hostels': 'पीजी और हॉस्टल',
  // visitors / QR
  'Scan visitor pass': 'आगंतुक पास स्कैन करें', 'Enter pass code': 'पास कोड दर्ज करें', 'Check in or out': 'चेक-इन या चेक-आउट', 'Show this QR at the gate': 'गेट पर यह क्यूआर दिखाएँ',
  // misc
  'Rent collected vs expenses, last 6 months': 'किराया वसूली बनाम खर्च, पिछले 6 माह', 'Sign in as': 'इस रूप में साइन इन', 'Photos': 'फ़ोटो', 'Receipts': 'रसीदें', 'Permissions': 'अनुमतियाँ',
};
