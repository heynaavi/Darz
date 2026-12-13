// What the screens show, in the language she chose. The Hindi line is the key: with Hindi chosen nothing
// is looked up, and a line with no entry stays in Hindi rather than going blank.
import { store } from './store';
import type { Child } from '../data/roster';
import { firstIn, nameIn, type Lang } from './lang';
import { showAge, fmt } from './numbers';

const D: Record<string, [mr: string, en: string]> = {
  // The conversation screen.
  // The call.
  'दर्ज को कॉल': ['दर्जला कॉल', 'Call Darz'],
  'कॉल': ['कॉल', 'Call'],
  'जुड़ रहा है…': ['जोडत आहे…', 'Connecting…'],
  'दर्ज बोल रही है': ['दर्ज बोलत आहे', 'Darz is speaking'],
  'कॉल खत्म': ['कॉल संपला', 'Call ended'],
  'बटन वाले फ़ोन से भी यही बात होती है। जो दर्ज होगा, चैट में दिखेगा।': ['बटणांच्या फोनवरूनही असंच बोलता येतं. जे नोंदवलं जाईल ते चॅटमध्ये दिसेल.', 'A keypad phone gets this same conversation. What gets recorded shows in the chat.'],
  'वापस चैट पर': ['परत चॅटवर', 'Back to chat'],
  'कॉल काटें': ['कॉल बंद करा', 'Hang up'],
  // The tour.
  'उदाहरण': ['उदाहरण', 'Example'],
  'सीखें': ['शिका', 'Learn'],
  'सीखिए': ['शिका', 'Learn'],
  'एक मिनट में: क्या बोलें, सब कहाँ है': ['एका मिनिटात: काय बोलायचं, सगळं कुठे आहे', 'In a minute: what to say, where things are'],
  'बस इतना ही। अब माइक छूकर पहला बच्चा बोलिए।': ['एवढंच. आता माइक दाबून पहिलं बाळ सांगा.', 'That is all. Now tap the mic and say your first child.'],
  'एक बार बोलिए': ['एकदा सांगा', 'Say it once'],
  'रंग बताता है सेहत': ['रंग सांगतो तब्येत', 'The colour tells the health'],
  'गलती हो तो बोल दीजिए': ['चूक झाली तर सांगा', 'Wrong? Just say so'],
  'सब कहाँ रहता है': ['सगळं कुठे असतं', 'Where everything is'],
  'कुछ भी पूछिए': ['काहीही विचारा', 'Ask anything'],
  'माइक छूकर बच्चे का नाम, वज़न और लंबाई एक साथ बोलिए। मैं रिकॉर्ड भरकर पढ़ दूँगी और ज़ोन बता दूँगी।': ['माइक दाबून बाळाचं नाव, वजन आणि उंची एकत्र सांगा. मी नोंद भरून वाचून दाखवेन आणि झोन सांगेन.', 'Tap the mic and say the child’s name, weight and height together. I fill the record, read it back and tell you the zone.'],
  'हरा मतलब ठीक। पीला मतलब वज़न कम, खाने की सलाह दीजिए। लाल मतलब गंभीर, आज ही एन आर सी भेजिए।': ['हिरवा म्हणजे ठीक. पिवळा म्हणजे वजन कमी, आहाराचा सल्ला द्या. लाल म्हणजे गंभीर, आजच एन आर सी ला पाठवा.', 'Green means fine. Yellow means underweight, give feeding advice. Red means severe, send the child to the NRC today.'],
  'कुछ गलत सुना हो तो बस बोलिए, जैसे नहीं, लंबाई पचासी। मैं ठीक कर दूँगी।': ['काही चुकीचं ऐकलं असेल तर फक्त सांगा, जसं नाही, उंची पंच्याऐंशी. मी दुरुस्त करेन.', 'If I heard something wrong, just say so, like no, height eighty-five. I will fix it.'],
  'ऊपर की पट्टी में आज की गिनती है। उसे या नीचे सूची का बटन छुएँ, तो हर बच्चा और उसका पिछला रिकॉर्ड दिखेगा। सब आपके फ़ोन में रहता है।': ['वरच्या पट्टीत आजची मोजणी आहे. ती किंवा खालचं यादीचं बटण दाबा, प्रत्येक बाळ आणि त्याची मागची नोंद दिसेल. सगळं तुमच्या फोनमध्ये राहतं.', 'The bar at the top counts today. Tap it, or the list button below, to see every child and their last record. Everything stays on your phone.'],
  'जो आप बोलती हैं, मुझे याद रहता है। पूछिए कितने बाकी हैं, किसी बच्चे का पिछला वज़न, या काम का कोई भी सवाल।': ['तुम्ही जे सांगता ते मला लक्षात राहतं. विचारा किती बाकी आहेत, एखाद्या बाळाचं मागचं वजन, किंवा कामाचा कोणताही प्रश्न.', 'I remember what you tell me. Ask how many are left, a child’s last weight, or any question about your work.'],
  'पिंकी, आठ किलो तीन सौ, लंबाई चौरासी': ['पिंकी, आठ किलो तीनशे, उंची चौऱ्याऐंशी', 'Pinky, eight kilo three hundred, height eighty-four'],
  'नहीं, लंबाई पचासी': ['नाही, उंची पंच्याऐंशी', 'No, height eighty-five'],
  'अगले महीने फिर तौलिए': ['पुढच्या महिन्यात पुन्हा वजन करा', 'Weigh again next month'],
  'ऊपर की पट्टी': ['वरची पट्टी', 'The bar at the top'],
  'आज कितने बच्चे हो गए, कौन बाकी': ['आज किती बाळं झाली, कोण बाकी', 'How many are done today, who is left'],
  'सूची का बटन': ['यादीचं बटण', 'The list button'],
  'हर बच्चा, उसका पिछला रिकॉर्ड, नया बच्चा जोड़ें': ['प्रत्येक बाळ, त्याची मागची नोंद, नवीन बाळ जोडा', 'Every child, their last record, add a new child'],
  'कीबोर्ड': ['कीबोर्ड', 'Keyboard'],
  'बोल न सकें तो लिखिए': ['बोलता येत नसेल तर लिहा', 'Type when you cannot speak'],
  'आपके फ़ोन में': ['तुमच्या फोनमध्ये', 'On your phone'],
  'नेटवर्क न हो, तब भी कुछ नहीं खोता': ['नेटवर्क नसलं तरी काही हरवत नाही', 'Nothing is lost without a signal'],
  'कितने बच्चे बाकी हैं?': ['किती बाळं बाकी आहेत?', 'How many children are left?'],
  'गुड़िया का पिछला वज़न कितना था?': ['गुडियाचं मागचं वजन किती होतं?', 'What did Gudiya weigh last time?'],
  'बच्चे का वज़न कम है तो क्या खिलाएँ?': ['बाळाचं वजन कमी असेल तर काय खाऊ घालू?', 'What should I feed a child who is underweight?'],
  'शुरू करें': ['सुरू करा', 'Start'],
  'आगे': ['पुढे', 'Next'],
  'छोड़ें': ['सोडा', 'Skip'],
  'बोलिए: “रेफ़र कर दिया” या “कल”': ['बोला: “रेफर केलं” किंवा “उद्या”', 'Say: “referred” or “tomorrow”'],
  'मेरी आवाज़ नहीं निकल पाई। फ़ोन की आवाज़ बढ़ाकर मेरी बात को छुइए।': ['माझा आवाज ऐकू आला नाही. फोनचा आवाज वाढवून माझ्या ओळीला स्पर्श करा.', 'My voice did not play. Turn up the volume and tap my line.'],
  'फिर से सुनिए': ['पुन्हा ऐका', 'Hear it again'],
  'नई बातचीत': ['नवीन संवाद', 'New chat'],
  'नई': ['नवीन', 'New'],
  'अभी की बातचीत': ['आताचा संवाद', 'This chat'],
  'पिछली बातचीत ऊपर है': ['मागचा संवाद वर आहे', 'Earlier chats are above'],
  'आज के लिए: बोलिए, या छुइए': ['आजसाठी: बोला, किंवा दाबा', 'For today: say it, or tap'],
  'आज गंभीर, अभी रेफ़र नहीं': ['आज गंभीर, अजून रेफर नाही', 'Severe today, not referred yet'],
  'अधूरा छोड़ा था': ['अर्धवट राहिलं होतं', 'Left half done'],
  'आज बाकी': ['आज बाकी', 'Still to do today'],
  'पिछली बार नहीं आया': ['मागच्या वेळी आलं नाही', 'Missed last time'],
  'पूरा करें': ['पूर्ण करा', 'Finish'],
  'काम': ['काम', 'To do'],
  'सार': ['सारांश', 'Summary'],
  'सवाल': ['प्रश्न', 'Ask'],
  'कल रेफ़र': ['उद्या रेफर', 'Refer tomorrow'],
  'कितने बाकी': ['किती बाकी', 'How many left'],
  'आप जिस भाषा में बोलेंगी, दर्ज उसी में जवाब देगी। यहाँ बदलना ज़रूरी नहीं।': ['तुम्ही ज्या भाषेत बोलाल, त्याच भाषेत दर्ज उत्तर देईल. इथे बदलायची गरज नाही.', 'Darz answers in whatever language you speak. You do not need to change this.'],
  'अभी दर्ज नहीं किया।': ['अजून नोंद केली नाही.', 'Not saved yet.'],
  'आज का रिकॉर्ड हटा दिया': ['आजची नोंद काढली', "Today's record removed"],
  'आज का सार': ['आजचा सारांश', "Today's summary"],
  'आज का सार और फ़ॉर्म देखें': ['आजचा सारांश आणि फॉर्म पहा', "See today's summary and form"],
  'आज नहीं आया': ['आज आलं नाही', 'Did not come today'],
  'आज ही कीजिए': ['आजच करा', 'Do this today'],
  'आवाज़ साफ़ नहीं आई। माइक छूकर फिर बोलिए।': ['आवाज स्पष्ट आला नाही. माइक दाबून पुन्हा बोला.', 'I could not hear that clearly. Tap the mic and say it again.'],
  'इस ब्राउज़र में सुनना नहीं चलता। Chrome में खोलिए, या लिखकर बताइए।': ['या ब्राउझरमध्ये ऐकणं चालत नाही. Chrome मध्ये उघडा, किंवा लिहून सांगा.', 'This browser cannot listen. Open in Chrome, or type instead.'],
  'ऐसे बोलिए, या छूकर आज़माइए': ['असं बोला, किंवा दाबून पहा', 'Say it like this, or tap to try'],
  'कल': ['उद्या', 'Tomorrow'],
  'क्या बदलना है?': ['काय बदलायचं?', 'What should change?'],
  'छूकर अगला बच्चा बोलिए': ['दाबून पुढचं बाळ सांगा', 'Tap and say the next child'],
  'जवाब': ['उत्तर', 'Answer'],
  'जवाब बोलिए, या ऊपर छुएँ': ['उत्तर सांगा, किंवा वर दाबा', 'Say your answer, or tap above'],
  'जवाब सुन रही हूँ': ['उत्तर ऐकतेय', 'Listening for your answer'],
  'दर्ज': ['नोंद', 'Saved'],
  'नया बच्चा जोड़ा': ['नवीन बाळ जोडलं', 'New child added'],
  'नया बच्चा?': ['नवीन बाळ?', 'A new child?'],
  'नहीं': ['नाही', 'No'],
  'नहीं आया': ['आलं नाही', 'Absent'],
  'नहीं, नाम गलत सुना': ['नाही, नाव चुकीचं ऐकलं', 'No, you misheard the name'],
  'नेटवर्क नहीं है, इसलिए अभी सुन नहीं सकती। लिखकर बताइए।': ['नेटवर्क नाही, म्हणून आत्ता ऐकू शकत नाही. लिहून सांगा.', 'There is no network, so I cannot listen right now. Type instead.'],
  'नोट': ['नोंद', 'Note'],
  'पक्का कर लूँ?': ['खात्री करू?', 'Let me check'],
  'पहली बार': ['पहिल्यांदा', 'First time'],
  'पहले': ['आधी', 'Before'],
  'पिछले महीने जितना': ['मागच्या महिन्याइतकंच', 'Same as last month'],
  'बंद करें': ['बंद करा', 'Close'],
  'बच्चे': ['बाळं', 'children'],
  'बच्चे का नाम दोबारा बोलिए, या सूची में से चुनिए।': ['बाळाचं नाव पुन्हा सांगा, किंवा यादीतून निवडा.', "Say the child's name again, or pick from the list."],
  'बच्चे का नाम, वज़न, लंबाई…': ['बाळाचं नाव, वजन, उंची…', "The child's name, weight, height…"],
  'बच्चों की सूची': ['बाळांची यादी', 'Children'],
  'बता रही हूँ… बीच में बोलना हो तो माइक छुएँ': ['सांगतेय… मध्येच बोलायचं असेल तर माइक दाबा', 'Speaking… tap the mic to cut in'],
  'बदला': ['बदललं', 'Changed'],
  'बोलिए, दर्ज हो जाएगा।': ['बोला, नोंद होईल.', 'Just say it. It gets recorded.'],
  'बोलिए…': ['बोला…', 'Go ahead…'],
  'माइक की इजाज़त नहीं मिली। ब्राउज़र में माइक चालू कीजिए, या लिखकर बताइए।': ['माइकची परवानगी मिळाली नाही. ब्राउझरमध्ये माइक चालू करा, किंवा लिहून सांगा.', 'The microphone is blocked. Allow it in the browser, or type instead.'],
  'माइक नहीं मिला। इस ब्राउज़र को माइक की इजाज़त दीजिए, या लिखकर बताइए।': ['माइक सापडला नाही. या ब्राउझरला माइकची परवानगी द्या, किंवा लिहून सांगा.', 'No microphone found. Allow this browser to use it, or type instead.'],
  'यह नाम सूची में नहीं है। जोड़ना हो तो बताइए, लड़की है या लड़का।': ['हे नाव यादीत नाही. जोडायचं असेल तर सांगा, मुलगी आहे की मुलगा.', 'This name is not on your list. To add the child, tell me: girl or boy.'],
  'यह ब्राउज़र अभी सुन नहीं पा रहा। Chrome में खोलिए, या लिखकर बताइए।': ['हा ब्राउझर आत्ता ऐकू शकत नाही. Chrome मध्ये उघडा, किंवा लिहून सांगा.', 'This browser cannot listen right now. Open in Chrome, or type instead.'],
  'रेफ़रल': ['रेफरल', 'Referral'],
  'लिखो': ['लिहा', 'is right'],
  'सुन रही हूँ': ['ऐकतेय', 'Listening'],
  'सुन रही हूँ… रुकेंगी तो समझ लूँगी': ['ऐकतेय… थांबलात की समजून घेईन', 'Listening… I will take it when you pause'],
  'सेटिंग': ['सेटिंग', 'Settings'],
  'हटाया': ['काढलं', 'Removed'],
  'हाँ': ['हो', 'Yes'],
  'हो गया': ['झालं', 'Done'],
  '“हाँ”, या सही': ['“हो”, किंवा बरोबर', '“Yes”, or the right'],
  'नमस्ते': ['नमस्कार', 'Hello'],
  'बच्चे हो गए': ['बाळं झाली', 'children done'],
  'तौलकर वज़न और लंबाई बोलिए': ['वजन करून वजन आणि उंची सांगा', 'Weigh, then say weight and height'],
  'फ़ोन से': ['फोनवरून', 'by phone'],
  'छूकर बोलिए': ['दाबून बोला', 'Tap and speak'],
  'नाम · वज़न · लंबाई, एक साथ': ['नाव · वजन · उंची, एकत्र', 'Name · weight · height, together'],
  'फ़ोन पर रिकॉर्ड हो रहा है': ['फोनवर नोंद होत आहे', 'Being recorded by phone'],
  'टेस्ट कॉल चल रही है': ['टेस्ट कॉल सुरू आहे', 'Test call in progress'],
  'नाम सुन रही हूँ…': ['नाव ऐकत आहे…', 'Listening for the name…'],
  'आज रेफ़र करना है': ['आज रेफर करायचं आहे', 'Refer today'],
  'अगला बच्चा': ['पुढचं बाळ', 'Next child'],
  'रद्द करें': ['रद्द करा', 'Cancel'],
  'भेजें': ['पाठवा', 'Send'],
  'चुप होते ही अपने आप रुक जाएगा': ['तुम्ही थांबलात की आपोआप थांबेल', 'Stops by itself when you stop speaking'],
  'बोलना पूरा': ['बोलून झालं', 'Done speaking'],
  'फिर बोलिए': ['पुन्हा बोला', 'Say it again'],
  'सुन रही हूँ…': ['ऐकत आहे…', 'Listening…'],
  'नाम बोलिए': ['नाव सांगा', 'Say the name'],
  'सिर्फ़ वज़न बोलिए': ['फक्त वजन सांगा', 'Say only the weight'],
  'सिर्फ़ लंबाई बोलिए': ['फक्त उंची सांगा', 'Say only the height'],
  'नाम': ['नाव', 'Name'],
  'वज़न': ['वजन', 'Weight'],
  'लंबाई': ['उंची', 'Height'],
  'ऊँचाई': ['उंची', 'height'],
  'आवाज़ साफ़ नहीं आई। बटन छूकर फिर बोलिए, या नीचे लिखकर बताइए।': ['आवाज नीट आला नाही. बटण दाबून पुन्हा बोला, किंवा खाली लिहा.', "I didn't hear that clearly. Tap and say it again, or type it below."],
  'यह ब्राउज़र अभी सुन नहीं पा रहा। Chrome में खोलिए, या नीचे लिखकर बताइए।': ['हा ब्राउझर आत्ता ऐकू शकत नाही. Chrome मध्ये उघडा, किंवा खाली लिहा.', 'This browser cannot listen right now. Open in Chrome, or type below.'],
  'माइक नहीं मिला। फ़ोन या कंप्यूटर की सेटिंग में इस ब्राउज़र को माइक की इजाज़त दीजिए, या नीचे लिखकर बताइए।': ['माइक सापडला नाही. सेटिंगमध्ये या ब्राउझरला माइकची परवानगी द्या, किंवा खाली लिहा.', 'No microphone found. Allow this browser to use the mic in settings, or type below.'],
  'माइक की इजाज़त नहीं मिली। ब्राउज़र में माइक चालू कीजिए, या नीचे लिखकर बताइए।': ['माइकची परवानगी मिळाली नाही. ब्राउझरमध्ये माइक सुरू करा, किंवा खाली लिहा.', 'Microphone not allowed. Turn it on in the browser, or type below.'],
  'इस ब्राउज़र में सुनना नहीं चलता। Chrome में खोलिए, या नीचे लिखकर बताइए।': ['या ब्राउझरमध्ये ऐकणं चालत नाही. Chrome मध्ये उघडा, किंवा खाली लिहा.', 'Listening does not work in this browser. Open in Chrome, or type below.'],
  'नेटवर्क नहीं है, इसलिए अभी सुन नहीं सकती। नीचे लिखकर बताइए।': ['नेटवर्क नाही, म्हणून आत्ता ऐकू शकत नाही. खाली लिहा.', 'No network, so I cannot listen right now. Type below.'],
  'समझ रही हूँ…': ['समजून घेत आहे…', 'Working it out…'],
  'बता रही हूँ…': ['सांगत आहे…', 'Speaking…'],
  'फिर कोशिश करें': ['पुन्हा प्रयत्न करा', 'Try again'],
  'जैसे: “पिंकी देवी, आठ किलो तीन सौ ग्राम, लंबाई चौरासी”': ['जसं: “पिंकी देवी, आठ किलो तीनशे ग्रॅम, उंची चौऱ्याऐंशी”', 'For example: “Pinky Devi, eight kilos three hundred grams, height eighty-four”'],
  'पक्का?': ['नक्की?', 'Sure?'],
  'फिर सुनाओ': ['पुन्हा ऐकवा', 'Read again'],
  'आपने कहा': ['तुम्ही म्हणालात', 'You said'],
  'नंबर ग़लत है? उसे छूकर सिर्फ़ वही दोबारा बोलिए।': ['आकडा चुकला? त्यावर दाबून फक्त तोच पुन्हा सांगा.', 'A number is wrong? Tap it and say only that one again.'],
  'सही है': ['बरोबर आहे', 'Correct'],
  'ग़लत': ['चूक', 'Wrong'],
  'वज़न बदलें': ['वजन बदला', 'Change weight'],
  'लंबाई बदलें': ['उंची बदला', 'Change height'],
  'पढ़कर सुना रही हूँ': ['वाचून दाखवत आहे', 'Reading it back'],
  'जाँच लीजिए': ['तपासून पाहा', 'Please check'],
  'लड़की': ['मुलगी', 'girl'],
  'लड़का': ['मुलगा', 'boy'],
  'किलो': ['किलो', 'kg'],
  'सेमी': ['सेंमी', 'cm'],
  'बोलिए: “हाँ” या “नहीं”': ['म्हणा: “हो” किंवा “नाही”', 'Say “yes” or “no”'],
  'सुनिए…': ['ऐका…', 'Listen…'],
  'सही है?': ['बरोबर आहे का?', 'Is it right?'],
  'गंभीर': ['गंभीर', 'Severe'],
  'अब क्या करना है': ['आता काय करायचं', 'What to do now'],
  'रेफ़र कर दिया': ['रेफर केलं', 'Referred'],
  'कल करूँगी': ['उद्या करेन', 'Tomorrow'],
  'बस': ['झालं', 'Done'],
  'फ़ोन से सेव हुआ': ['फोनवरून सेव्ह झालं', 'Saved by phone'],
  'सेव हो गया': ['सेव्ह झालं', 'Saved'],
  'पिछले महीने से वज़न नहीं बढ़ा': ['मागच्या महिन्यापासून वजन वाढलं नाही', 'No weight gained since last month'],
  'की लड़की': ['च्या मुलीसाठी', 'girl'],
  'के लड़के': ['च्या मुलासाठी', 'boy'],
  'कल रेफ़र करना है': ['उद्या रेफर करायचं आहे', 'Refer tomorrow'],
  'पूछ रही हूँ': ['विचारत आहे', 'Asking'],
  'या ऊपर सही बच्चे को छू लीजिए': ['किंवा वर योग्य बाळावर दाबा', 'or tap the right child above'],
  'एक महीने में इतना फ़र्क़ नहीं होता। शायद मैंने ग़लत सुना।': ['एका महिन्यात इतका फरक पडत नाही. कदाचित मी चुकीचं ऐकलं.', 'That much change in one month is unlikely. I may have misheard.'],
  'पिछले महीने': ['मागच्या महिन्यात', 'Last month'],
  'आज सुना': ['आज ऐकलं', 'Heard today'],
  'अभी छोड़ दें, बाद में भरेंगे': ['आत्ता राहू द्या, नंतर भरू', 'Skip for now, fill in later'],
  'कौन सी': ['कोणती', 'Which'],
  'कौन सा': ['कोणता', 'Which'],
  'कौन सा बच्चा?': ['कोणतं बाळ?', 'Which child?'],
  'दो नाम सुनाई दिए।': ['दोन नावं ऐकू आली.', 'I heard two names.'],
  'इन पर ध्यान देना है': ['यांच्याकडे लक्ष द्यायचं आहे', 'Needs attention'],
  'फ़ॉर्म भर गया': ['फॉर्म भरला', 'form filled'],
  'देखें': ['पाहा', 'View'],
  'फ़ोन में सेव है': ['फोनमध्ये सेव्ह आहे', 'Saved on the phone'],
  'फ़ोन में सेव': ['फोनमध्ये सेव्ह', 'Saved on phone'],
  'नेटवर्क न हो तब भी रिकॉर्ड नहीं खोता': ['नेटवर्क नसलं तरी नोंद हरवत नाही', 'Records are kept even with no network'],
  'सुनाओ': ['ऐकवा', 'Read aloud'],
  'ठीक है': ['ठीक आहे', 'OK'],
  'वृद्धि निगरानी फ़ॉर्म': ['वाढ निरीक्षण फॉर्म', 'Growth monitoring form'],
  'यह सरकारी ऐप के फ़ॉर्म की नक़ल है। दर्ज ने इसे आपकी आवाज़ से भरा है, आपने कुछ टाइप नहीं किया।': ['ही सरकारी ॲपच्या फॉर्मची प्रतिकृती आहे. दर्जने तो तुमच्या आवाजाने भरला, तुम्ही काहीही टाइप केलं नाही.', "This is a replica of the government app's form. Darz filled it from your voice. You typed nothing."],
  'बच्चा': ['बाळ', 'Child'],
  'उम्र': ['वय', 'Age'],
  'स्थिति': ['स्थिती', 'Status'],
  'आज अभी कोई रिकॉर्ड नहीं।': ['आज अजून एकही नोंद नाही.', 'No records yet today.'],
  'आज का काम पूरा': ['आजचं काम पूर्ण', "Today's work is done"],
  'आज अब तक': ['आज आत्तापर्यंत', 'Today so far'],
  'NRC रेफ़र कर दिया': ['NRC ला रेफर केलं', 'Referred to NRC'],
  'कल NRC रेफ़र करना है': ['उद्या NRC ला रेफर करायचं आहे', 'Refer to NRC tomorrow'],
  'NRC रेफ़र करना बाकी है': ['NRC ला रेफर करायचं बाकी आहे', 'NRC referral pending'],
  'सामान्य': ['नेहमीचा', 'Normal'],
  'आज': ['आज', 'Today'],
  'बच्चे तौले': ['बाळांचं वजन झालं', 'children weighed'],
  'दर्ज की भाषा': ['दर्जची भाषा', 'Darz’s language'],
  'दर्ज कितनी तेज़ बोले': ['दर्ज किती वेगाने बोलेल', 'How fast Darz speaks'],
  'धीरे': ['हळू', 'Slow'],
  'लगाएँ': ['बसवा', 'Install'],
  'सुनना: चालू है।': ['ऐकणं: सुरू आहे.', 'Listening: working.'],
  'सुनना: इस ब्राउज़र में नहीं चलता। Chrome में खोलिए।': ['ऐकणं: या ब्राउझरमध्ये चालत नाही. Chrome मध्ये उघडा.', 'Listening: not available in this browser. Open in Chrome.'],
  'हिंदी आवाज़: मिल गई।': ['हिंदी आवाज: मिळाला.', 'Hindi voice: found.'],
  'हिंदी आवाज़: इस फ़ोन में नहीं मिली, इसलिए आवाज़ अलग लग सकती है।': ['हिंदी आवाज: या फोनमध्ये नाही, म्हणून आवाज वेगळा वाटू शकतो.', 'Hindi voice: not on this phone, so the voice may sound different.'],
  'दर्ज फ़ोन में लगा है': ['दर्ज फोनमध्ये बसवलं आहे', 'Darz is installed on this phone'],
  'दर्ज को फ़ोन में लगाइए': ['दर्ज फोनमध्ये बसवा', 'Install Darz on this phone'],
  'होम स्क्रीन से सीधे खुलता है।': ['होम स्क्रीनवरून थेट उघडतं.', 'Opens straight from the home screen.'],
  'नीचे “शेयर” छूकर “होम स्क्रीन में जोड़ें” चुनिए।': ['खाली “शेअर” दाबून “होम स्क्रीनवर जोडा” निवडा.', 'Tap “Share” below, then “Add to Home Screen”.'],
  'होम स्क्रीन पर ऐप की तरह खुलेगा।': ['होम स्क्रीनवर ॲपसारखं उघडेल.', 'It will open like an app from the home screen.'],
  'आंगनवाड़ी कार्यकर्ता': ['अंगणवाडी सेविका', 'Anganwadi worker'],
  'केंद्र': ['केंद्र', 'Centre'],
  'आवाज़ जाँचें': ['आवाज तपासा', 'Check voice'],
  'चलाना सीखें': ['कसं वापरायचं', 'How to use'],
  'आज के रिकॉर्ड मिटाएँ': ['आजच्या नोंदी पुसा', "Clear today's records"],
  'आज का वज़न': ['आजचं वजन', "Today's weighing"],
  'पिछली बार': ['मागच्या वेळी', 'last time'],
  'फिर': ['नंतर', 'Then'],
  'हो गए': ['झाली', 'Done'],
  'अभी कुछ सेव नहीं किया।': ['अजून काहीही सेव्ह केलेलं नाही.', 'Nothing has been saved yet.'],
  'दोबारा बोलिए': ['पुन्हा सांगा', 'again, please'],
  'ठीक': ['ठीक', 'Fine'],
  'वज़न कम': ['वजन कमी', 'Underweight'],
  'लाल ज़ोन': ['लाल झोन', 'Red zone'],
  'पीला ज़ोन': ['पिवळा झोन', 'Yellow zone'],
  'हरा ज़ोन': ['हिरवा झोन', 'Green zone'],
  'गंभीर कुपोषण': ['तीव्र कुपोषण', 'Severe malnutrition'],
  'वज़न कम है': ['वजन कमी आहे', 'Underweight'],
  'विकास ठीक है': ['वाढ ठीक आहे', 'Growing well'],
  'आज ही NRC भेजिए': ['आजच NRC ला पाठवा', 'Send to the NRC today'],
  'पोषण की सलाह दीजिए': ['पोषणाचा सल्ला द्या', 'Give nutrition advice'],
  'कुछ नहीं करना': ['काही करायची गरज नाही', 'Nothing to do'],
  'NRC यानी पोषण पुनर्वास केंद्र, जहाँ बहुत दुबले बच्चों का इलाज होता है।': ['NRC म्हणजे पोषण पुनर्वसन केंद्र, जिथे खूप अशक्त बाळांवर उपचार होतात.', 'NRC is the Nutrition Rehabilitation Centre, where very thin children are treated.'],
  '15 दिन में दोबारा तौलिए।': ['15 दिवसांनी पुन्हा वजन करा.', 'Weigh again in 15 days.'],
  'अगले महीने फिर तौलिए।': ['पुढच्या महिन्यात पुन्हा वजन करा.', 'Weigh again next month.'],
  'मेरी प्रोफ़ाइल': ['माझी प्रोफाइल', 'My profile'],
  'वापस': ['मागे', 'Back'],
  'यहाँ लिखिए…': ['इथे लिहा…', 'Type here…'],
  'लिखकर बताइए': ['लिहून सांगा', 'Type it'],
  'बाकी': ['बाकी', 'to go'],
  'बच्चे तौले गए': ['बाळांचं वजन झालं', 'children weighed'],
  'बच्चों का रिकॉर्ड': ['बाळांच्या नोंदी', "children's records"],
  'ग्राम': ['ग्रॅम', 'g'],
  'आवाज़': ['आवाज', 'Voice'],
  'हाँ, यही लिखो': ['हो, हेच लिहा', 'Yes, keep it'],
  'नहीं आए': ['आली नाहीत', 'did not come'],
  'आज नहीं आए': ['आज आली नाहीत', 'Did not come today'],
  'आए तो छूकर दर्ज कीजिए': ['आली तर स्पर्श करून नोंदवा', 'If they come, tap to record'],
  'अधूरा छोड़ा': ['अर्धवट राहिलं', 'Left half done'],
  'यहीं से आगे': ['इथून पुढे', 'Carry on'],
  'पक्का करेंगे': ['खात्री करू', 'will check'],
  'दर्ज की आवाज़': ['दर्जचा आवाज', 'Darz’s voice'],
  'पिछली बार की बातें': ['मागच्या वेळच्या नोंदी', 'Notes from before'],
  'नया बच्चा': ['नवीन बाळ', 'new child'],
  'बच्चे जोड़ें': ['मुलं जोडा', 'Add children'],
  'एक साथ कई बच्चे, बोलकर या लिखकर': ['एकाच वेळी अनेक मुलं, बोलून किंवा लिहून', 'Many at once, by voice or typing'],
  'एक साथ कई, बोलकर या लिखकर': ['एकाच वेळी अनेक, बोलून किंवा लिहून', 'Many at once, by voice or typing'],
  'आपके जोड़े हुए': ['तुम्ही जोडलेली', 'added by you'],
  'आपके जोड़े हुए बच्चे': ['तुम्ही जोडलेली मुलं', 'Children you added'],
  'सिर्फ़ नाम': ['फक्त नावं', 'Names only'],
  'नाम और जानकारी': ['नाव आणि माहिती', 'Names and details'],
  'जैसे: “सुनीता, राजू, आरती”': ['जसं: “सुनीता, राजू, आरती”', 'Like: “Sunita, Raju, Aarti”'],
  'जैसे: “सुनीता, 2 साल की लड़की, 10 किलो, 80 सेमी”': ['जसं: “सुनीता, 2 वर्षांची मुलगी, 10 किलो, 80 सेमी”', 'Like: “Sunita, 2-year-old girl, 10 kg, 80 cm”'],
  'बच्चे जोड़ दिए': ['मुलं जोडली', 'children added'],
  'नाम से अंदाज़ा': ['नावावरून अंदाज', 'guessed from name'],
  'साल': ['वर्षं', 'yrs'],
  'महीने': ['महिने', 'mo'],
  'हटाएँ': ['काढा', 'Remove'],
  'पहले से सूची में है, फिर से नहीं जुड़ेगा': ['आधीच यादीत आहे, पुन्हा जोडलं जाणार नाही', 'Already on the list, will not be added again'],
  'या लिखिए': ['किंवा लिहा', 'Or type'],
  'एक लाइन में एक नाम': ['एका ओळीत एक नाव', 'One name per line'],
  'एक लाइन में एक बच्चा: नाम, उम्र, लड़का/लड़की, वज़न, लंबाई': ['एका ओळीत एक बाळ: नाव, वय, मुलगा/मुलगी, वजन, उंची', 'One child per line: name, age, boy/girl, weight, height'],
  'पढ़ें': ['वाचा', 'Read'],
  'पहले से सूची में हैं': ['आधीच यादीत आहेत', 'already on the list'],
  'सूची से हटा दें?': ['यादीतून काढू?', 'remove from the list?'],
  'और बोलिए': ['आणखी सांगा', 'Say more'],
  'बोलिए': ['सांगा', 'Speak'],
  'जोड़ें': ['जोडा', 'Add'],
  'यह हो नहीं सकता, फिर बोलिए': ['हे असू शकत नाही, पुन्हा सांगा', 'can’t be right, say it again'],
  'बच्चे के बारे में कुछ जोड़ें': ['बाळाबद्दल काही जोडा', 'Add a note about the child'],
  'जैसे: “खाना कम खा रहा है”': ['उदा: “कमी जेवतोय”', 'Like: “not eating well”'],
  'सबसे साफ़ · इंटरनेट से': ['सर्वात स्पष्ट · इंटरनेटवरून', 'Clearest · uses internet'],
  'फ़ोन की आवाज़ · बिना इंटरनेट': ['फोनचा आवाज · इंटरनेटशिवाय', 'Phone’s voice · works offline'],
  'पिछले महीने से बहुत अलग है। सही है तो “हाँ” कहिए, नहीं तो सही नंबर बोलिए।': ['मागच्या महिन्यापेक्षा खूप वेगळं आहे. बरोबर असेल तर “हो” म्हणा, नाहीतर बरोबर आकडा सांगा.', 'Very different from last month. Say “yes” if it is right, or say the correct number.'],
  'आज के सभी रिकॉर्ड मिटा दें?': ['आजच्या सगळ्या नोंदी पुसायच्या?', "Clear all of today's records?"],
};

export const tx = (l: Lang, hi: string): string => (l === 'hi' ? hi : D[hi]?.[l === 'mr' ? 0 : 1] ?? hi);
const lang = (): Lang => store.get().lang;
/** A screen line in the language she chose. */
export const t = (hi: string): string => tx(lang(), hi);
/** A child's name as shown: Devanagari for Hindi and Marathi, Roman for English. */
export const nm = (c: Child): string => nameIn(lang(), c);
export const firstNm = (c: Child): string => firstIn(lang(), c);
/** "2 साल 3 महीने", "2 वर्षं 3 महिने", "2 y 3 m". */
export function ageL(months: number | undefined): string {
  if (months === undefined) return '';
  const l = lang();
  if (l === 'hi') return showAge(months);
  const y = Math.floor(months / 12);
  const m = months % 12;
  const parts: string[] = [];
  if (l === 'en') { if (y) parts.push(`${y} y`); if (m) parts.push(`${m} m`); return parts.join(' ') || 'newborn'; }
  if (y) parts.push(`${y} ${y === 1 ? 'वर्ष' : 'वर्षं'}`);
  if (m) parts.push(`${m} ${m === 1 ? 'महिना' : 'महिने'}`);
  return parts.join(' ') || 'नवजात';
}

const pick = <A,>(hi: A, mr: A, en: A): A => { const l = lang(); return l === 'hi' ? hi : l === 'mr' ? mr : en; };
/** Weight gained or lost since last month, as the chip on the result screen shows it. */
export const gainL = (g: number): string => g >= 1000
  ? pick(`पिछले महीने से +${fmtKg(g)} किलो`, `मागच्या महिन्यापासून +${fmtKg(g)} किलो`, `+${fmtKg(g)} kg since last month`)
  : g > 0
  ? pick(`पिछले महीने से +${g} ग्राम`, `मागच्या महिन्यापासून +${g} ग्रॅम`, `+${g} g since last month`)
  : g === 0 ? t('पिछले महीने से वज़न नहीं बढ़ा')
  : pick(`पिछले महीने से ${-g} ग्राम कम`, `मागच्या महिन्यापेक्षा ${-g} ग्रॅम कमी`, `${-g} g less than last month`);
/** The WHO line under the scale: what the two cut-offs are for a child of this height. */
export const whoL = (height: string, under2: boolean, girl: boolean, sd3: string, sd2: string): string => pick(
  `${height} सेमी ${under2 ? 'लंबाई' : 'ऊँचाई'} ${girl ? 'की लड़की' : 'के लड़के'} के लिए WHO मानक: ${sd3} किलो से कम गंभीर, ${sd2} किलो से कम वज़न कम।`,
  `${height} सेंमी उंचीच्या ${girl ? 'मुलीसाठी' : 'मुलासाठी'} WHO मानक: ${sd3} किलोपेक्षा कमी गंभीर, ${sd2} किलोपेक्षा कमी म्हणजे वजन कमी.`,
  `WHO standard for a ${girl ? 'girl' : 'boy'} ${height} cm ${under2 ? 'long' : 'tall'}: below ${sd3} kg is severe, below ${sd2} kg is underweight.`);
export const fromL = (kg: string): string => pick(`${kg} से`, `${kg} पासून`, `from ${kg}`);
export const fineFromL = (kg: string): string => pick(`${kg} किलो से ठीक`, `${kg} किलोपासून ठीक`, `fine from ${kg} kg`);
export const onlyL = (word: string): string => pick(`सिर्फ़ ${word} बोलिए`, `फक्त ${word} सांगा`, `Say only the ${word.toLowerCase()}`);
export const againL = (word: string): string => pick(`${word} दोबारा बोलिए`, `${word} पुन्हा सांगा`, `Say the ${word.toLowerCase()} again`);
/** The check screen's heading: is the number heard the right one? */
export const sureL = (word: string, value: string, unit: string): string => pick(`${value} ${unit} सही है?`, `${value} ${unit} बरोबर आहे?`, `Is ${value} ${unit} right?`);
const fmtKg = (g: number) => String(Math.round(g / 100) / 10);
export const otherFineL = (word: string, value: string, unit: string): string => pick(`${word} ठीक है: ${value} ${unit}। `, `${word} बरोबर आहे: ${value} ${unit}. `, `${word} is fine: ${value} ${unit}. `);
export const sameNameL = (n: number): string => pick(`इस नाम के ${n} बच्चे हैं।`, `या नावाची ${n} बाळं आहेत.`, `There are ${n} children with this name.`);
export const sayThisL = (what: string): string => pick(`बोलिए: “${what}”`, `म्हणा: “${what}”`, `Say “${what}”`);
export const weighAgainL = (date: string): string => pick(`${date} को दोबारा तौलना है`, `${date} ला पुन्हा वजन करायचं आहे`, `Weigh again on ${date}`);
/** "रविवार, 13 दिसंबर" for Hindi (unchanged); the phone's own Marathi or English date otherwise. */
export function dateL(hi: string, daysAhead = 0, weekday = true): string {
  const l = lang();
  if (l === 'hi') return hi;
  return new Date(Date.now() + daysAhead * 86400000).toLocaleDateString(l === 'mr' ? 'mr-IN' : 'en-IN', { ...(weekday ? { weekday: 'long' as const } : {}), day: 'numeric', month: 'long' });
}
/** The age-and-sex tag that tells two children of one name apart: "2 साल वाली", "2 वर्षांची", "the 2-year-old girl". */
export function tagL(months: number | undefined, sex: 'M' | 'F', hi: string): string {
  const l = lang();
  if (l === 'hi') return hi;
  if (months === undefined) return l === 'en' ? `the ${sex === 'F' ? 'girl' : 'boy'}` : sex === 'F' ? 'मुलगी' : 'मुलगा';
  const y = months >= 12; const n = y ? Math.floor(months / 12) : months;
  if (l === 'en') return `the ${n}-${y ? 'year' : 'month'}-old ${sex === 'F' ? 'girl' : 'boy'}`;
  return `${n} ${y ? (n === 1 ? 'वर्षाच' : 'वर्षांच') : (n === 1 ? 'महिन्याच' : 'महिन्यांच')}${sex === 'F' ? 'ी' : 'ा'}`;
}

/** "2 साल 3 महीने · पिछली बार 8.9 किलो, 84 सेमी", or as much of it as is known; "नया बच्चा" for a child with nothing yet. */
export function aboutL(c: Child, withHeight = true): string {
  const parts: string[] = [];
  const age = ageL(c.ageMonths);
  if (age) parts.push(age);
  const w = c.last.weight, h = c.last.height;
  if (w !== undefined || h !== undefined) {
    const nums = [w !== undefined ? `${fmt(w)} ${t('किलो')}` : '', withHeight && h !== undefined ? `${fmt(h)} ${t('सेमी')}` : ''].filter(Boolean).join(', ');
    if (nums) parts.push(`${t('पिछली बार')} ${nums}`);
  }
  if (!parts.length || (c.added && w === undefined)) parts.push(t('नया बच्चा'));
  return parts.join(' · ');
}
