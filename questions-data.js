(function (global) {
  'use strict';

  // 國二生活情境題庫（第 3～4 冊，五科齊備，含英文聽力優先與三層費曼口訣）
  var builtinG8Bank = [
    // 數學（國二：乘法公式、畢氏定理、因式分解、一元二次方程式、折扣與等差）
    {
      id: 'G8-MATH-01', subject: '數學', topic: '乘法公式與多項式',
      scenario: '超商推出「第二件 6 折」與滿額折價活動，小翔在結帳前想用心算快速算出 98 × 102 的金額。',
      question: '利用國二所學的乘法公式計算 98 × 102，下列哪一種拆法與結果完全正確？',
      options: {
        A: '(100 - 2)(100 + 2) = 100² - 2² = 9996',
        B: '(100 - 2)(100 + 2) = 100² + 2² = 10004',
        C: '(100 - 2)(100 + 2) = 100² - 2 = 9998',
        D: '(100 - 2)(100 + 2) = 100² - 400 + 4 = 9604'
      },
      answer: 'A',
      feynman: '把 98 想成「100 少 2」，102 想成「100 多 2」，就像一正一負剛好對稱！平方差公式是「大的平方減小的平方」，所以是 10000 - 4 = 9996。選 B 是把減號看成加號；選 C 忘了把 2 也平方；選 D 是誤用了 (100-2)² 的完全平方公式。',
      tip: '看到兩個數剛好在整百（或整十）兩側對稱，立刻寫成 (a+b)(a-b) = a² - b²，並檢查尾數 8×2=16（個位必為 6）。',
      mnemonic: '一加一減平方差，頭平減尾莫加錯，個位驗算秒鎖定！'
    },
    {
      id: 'G8-MATH-02', subject: '數學', topic: '平方根與畢氏定理',
      scenario: '小安從高雄捷運巨蛋站出口出發，先向東走 600 公尺買飲料，再向北轉彎走 800 公尺抵達補習班。',
      question: '若從捷運站出口沿直線飛到補習班，這兩點的直線距離是多少公尺？',
      options: {
        A: '700 公尺（兩段距離取平均）',
        B: '1000 公尺（600² + 800² 開根號）',
        C: '1400 公尺（兩段步行距離直接相加）',
        D: '1200 公尺（800 加上 600 的一半）'
      },
      answer: 'B',
      feynman: '向東再向北轉彎形成一個直角三角形！兩股分別是 600 和 800，比例剛好是超常見的 3：4：5（放大 200 倍），所以斜邊直線距離就是 5 × 200 = 1000 公尺。選 C 是把走路總長當成直線距離，掉進生活直覺陷阱！',
      tip: '看到「向東又向北／牆壁與梯子」，先畫直角三角形，約分找出 3:4:5 或 5:12:13 畢氏數，免算大數字。',
      mnemonic: '東轉北是直角腰，三四五倍直接套，斜邊一定最長條！'
    },
    {
      id: 'G8-MATH-03', subject: '數學', topic: '一元二次方程式',
      scenario: '班上園遊會想在長 12 公尺、寬 8 公尺的空地四周保留等寬走道 x 公尺，讓中間攤位區面積剛好是 60 平方公尺。',
      question: '若依題意列式 (12 - 2x)(8 - 2x) = 60，求走道寬度 x 應為多少公尺？',
      options: {
        A: 'x = 1 公尺（另一解 x = 9 不合）',
        B: 'x = 2 公尺（另一解 x = 8 不合）',
        C: 'x = 1.5 公尺（兩邊各扣一次 x）',
        D: 'x = 9 公尺（代入方程式也成立）'
      },
      answer: 'A',
      feynman: '四周都有走道，所以長和寬「左右／上下各扣一次」，要扣 2x！把 x=1 代入：(12-2)(8-2) = 10×6 = 60，剛剛好！雖然數學解出 x=9 也滿足式子，但寬才 8 公尺怎麼可能扣 18 公尺走道？選 D 就是忘了檢查生活合理性！',
      tip: '選擇題遇到應用題方程，把選項數字直接代回 (12-2x)(8-2x) 驗算最快，同時記得檢查邊長必須 > 0。',
      mnemonic: '四周走道扣二x，雙解必驗合不合，代入選項三秒得！'
    },
    {
      id: 'G8-MATH-04', subject: '數學', topic: '因式分解',
      scenario: '社團要將一張面積為 (x² + 5x + 6) 平方公分的長方形海報，裁切成整數多項式邊長的展示框。',
      question: '這張海報的長與寬最可能是下列哪一組多項式？',
      options: {
        A: '(x + 1) 與 (x + 6)',
        B: '(x + 2) 與 (x + 3)',
        C: '(x - 2) 與 (x - 3)',
        D: '(x + 5) 與 (x + 1)'
      },
      answer: 'B',
      feynman: '十字交乘法就像找「兩個數字相乘是 6、相加是 5」。2 × 3 = 6 且 2 + 3 = 5，完全命中！選 A 雖然乘起來是 6 但相加是 7；選 C 相加會變 -5，符號正負看反了。',
      tip: '先看常數項的乘積（尾數相乘 = +6），再檢驗一次項係數（相加 = +5），符號同正才選兩個加號。',
      mnemonic: '尾數相乘看常數，交叉相加對中項，正負符號莫看反！'
    },
    {
      id: 'G8-MATH-05', subject: '數學', topic: '數列與級數',
      scenario: '小芸為了國二期末考規劃背單字：第 1 天背 10 個，之後每天比前一天多背 3 個單字。',
      question: '依照這個等差規律，第 10 天當天小芸要背幾個單字？',
      options: {
        A: '37 個（10 + 9 × 3）',
        B: '40 個（10 + 10 × 3）',
        C: '34 個（10 + 8 × 3）',
        D: '30 個（10 × 3 直接相乘）'
      },
      answer: 'A',
      feynman: '第 1 天已經是起點 10 個，從第 1 天走到第 10 天中間只跨了「9 個間隔」（不是 10 個！），每跨 1 天多 3 個，所以是 10 + 9×3 = 37 個。選 B 是最常見的「植樹問題多加一次公差」陷阱！',
      tip: '等差第 n 項公式 aₙ = a₁ + (n - 1)d，永遠記得先「項數減 1」再乘公差 d。',
      mnemonic: '首項加上減一差，第幾項就減一跳，切莫直接乘滿號！'
    },
    // 國文（國二：文言短篇、修辭、應用文、閱讀判讀）
    {
      id: 'G8-CHI-01', subject: '國文', topic: '文言文閱讀入門',
      scenario: '小宇讀到古人勸學短文：「學如逆水行舟，不進則退；心似平原走馬，易放難收。」班導師把它貼在教室後方勉勵段考。',
      question: '這段話主要提醒同學在準備段考時，應保持哪一種學習態度？',
      options: {
        A: '持續前進並約束專注力，避免鬆懈退步',
        B: '考前熬夜強記所有內容，考完即可完全放鬆',
        C: '挑選水流平緩的科目練習，避開困難單元',
        D: '多到戶外騎馬划船運動，就能自然提升成績'
      },
      answer: 'A',
      feynman: '想像你在逆流划船，只要手一停就會被水沖回去；心像在草原狂奔的馬，一分心滑手機就很難拉回來！所以重點是「每天持續往前＋管好自己的心」。選 D 是望文生義，把比喻當成真的去划船騎馬。',
      tip: '看到「如、似」開頭的古文句子，先抓比喻背後的抽象道理（學＝前進、心＝收斂），刪掉只照字面解釋的選項。',
      mnemonic: '古文見如先找喻，字面直譯多陷阱，緊扣學習與修心！'
    },
    {
      id: 'G8-CHI-02', subject: '國文', topic: '修辭手法',
      scenario: '社區群組分享一段高雄傍晚寫景貼文：「愛河的水面揉碎了夕陽的金粉，輕輕把晚風哄進夢鄉。」',
      question: '這句描寫中「輕輕把晚風哄進夢鄉」最明顯運用了哪一種修辭技巧？',
      options: {
        A: '轉化（擬人），賦予河水哄睡晚風的人類動作',
        B: '誇飾，將晚風的風速誇大成強烈颱風的威力',
        C: '設問，透過反覆提問引導讀者思考夕陽去向',
        D: '排比，連續使用三個結構相同的句子加強氣勢'
      },
      answer: 'A',
      feynman: '「哄進夢鄉」是媽媽哄小寶寶睡覺的動作！作者把沒有生命的愛河寫得像溫柔的人一樣會哄晚風睡覺，這就是擬人（轉化）。句中沒有問號所以不是設問，也沒有三句排排站所以不是排比。',
      tip: '判別修辭先找「動詞主詞」：非人類主詞配上人類專屬動作（哄、笑、招手）＝擬人轉化！',
      mnemonic: '物作人動是擬人，問號設問三句排，動詞線索最明白！'
    },
    {
      id: 'G8-CHI-03', subject: '國文', topic: '詞語運用',
      scenario: '同學傳訊息說：「今天自然段考題目好難，我寫完後覺得『如釋重負』，但又怕粗心『功虧一簣』。」',
      question: '關於訊息中兩個成語的用法判斷，下列何者正確？',
      options: {
        A: '兩者皆正確，分別表現卸下壓力與差一步失敗的擔憂',
        B: '「如釋重負」誤用，此詞只能用來形容搬完重物',
        C: '「功虧一簣」誤用，此詞是用來讚美別人功勞很大',
        D: '兩者皆誤用，因為考試與挑土搬運完全沒有關係'
      },
      answer: 'A',
      feynman: '「如釋重負」就像把超重的書包放下，形容考完試鬆一口氣；「功虧一簣」是堆土山只差最後一筐土就功敗垂成，形容本來會寫卻粗心錯在最後一步！兩個成語放在考場情境都超貼切。選 C 是把「虧（缺少）」誤當成「功勞」。',
      tip: '遇到成語雙判題，先拆關鍵字：「釋＝放下、虧＝缺少」，確認語境褒貶與因果是否一致。',
      mnemonic: '成語拆字辨褒貶，釋重卸壓虧差步，語境對齊不迷路！'
    },
    {
      id: 'G8-CHI-04', subject: '國文', topic: '語文知識統整',
      scenario: '班上準備寫一張感謝卡片送給即將退休的國文老師，小晴猶豫開頭稱謂與結尾敬詞該怎麼寫才不失禮。',
      question: '寫給老師的書信或卡片，下列哪一組「提稱語／問候語」使用最得體？',
      options: {
        A: '函丈／敬請 教安',
        B: '膝下／敬請 福安',
        C: '大鑒／順頌 商祺',
        D: '如晤／即問 近好'
      },
      answer: 'A',
      feynman: '對師長要用「函丈、壇席」搭配「教安、道安」；「膝下」是寫給父母長輩的，「商祺」是給做生意的人，「如晤／近好」則是給平輩或晚輩的。記住「師長配教安」就不會送錯禮貌用語！',
      tip: '書信應用文先鎖定「收信人身分」：師長→教安/函丈、父母→膝下/福安、平輩→大鑒/近好。',
      mnemonic: '對師函丈祝教安，父母膝下平輩安，身分對位不失禮！'
    },
    {
      id: 'G8-CHI-05', subject: '國文', topic: '白話文閱讀',
      scenario: '社群媒體流傳一則短貼文：「某款能量飲喝一瓶能讓記憶力暴增三倍，網友實測隔天考滿分！」下方卻沒有任何研究出處或成分標示。',
      question: '從媒體識讀與閱讀判讀的角度，面對這類訊息最合理的做法為何？',
      options: {
        A: '保持懷疑並查證科學出處與成分標示，不輕信誇大宣稱',
        B: '立刻轉傳到班級群組，讓全班同學在段考前一起團購',
        C: '因為有網友實測滿分的例子，即可認定內容百分之百真實',
        D: '只要貼文按讚數超過一萬，就不需要再查證資料來源'
      },
      answer: 'A',
      feynman: '單一網友說法跟按讚數都不能證明效果是真的！閱讀資訊就像當偵探：看到「暴增三倍、保證滿分」這種誇張字眼，又沒有實驗出處，一定要先查證再決定。選 C、D 是常見的「從眾與個案盲信」誤區。',
      tip: '閱讀素養題看到「立刻、百分百、只要按讚就」等絕對字眼，通常是錯誤誘答，優先選「查證來源、客觀判斷」。',
      mnemonic: '絕對字眼多陷阱，誇大無源先查證，客觀理性最穩當！'
    },
    // 英文（國二生活化英文 ＋ 語音朗讀優先 Listening-First）
    {
      id: 'G8-ENG-01', subject: '英文', topic: '簡短對話聽力', type1: '聽力題', listeningFirst: true,
      scenario: '你在高雄捷運美麗島站轉車，聽到一段兩位同學討論搭紅線與橘線時間的對話。',
      audioText: 'Boy: Hurry up! Our train to Central Park leaves at seven thirty. Girl: Relax, it is only seven fifteen now. We still have enough time to buy a bottle of water.',
      transcript: 'Boy: Hurry up! Our train to Central Park leaves at seven thirty.\nGirl: Relax, it is only seven fifteen now. We still have enough time to buy a bottle of water.',
      question: 'Listen carefully! How many minutes do they still have before the train leaves?',
      options: {
        A: '15 minutes',
        B: '30 minutes',
        C: '45 minutes',
        D: '5 minutes'
      },
      answer: 'A',
      feynman: '對話說火車 7:30（seven thirty）開，現在才 7:15（seven fifteen），相減剛好還有 15 分鐘可以買瓶水！選 B 是直接抓到聽見的數字 thirty（30）沒做減法，這正是聽力最愛考的時間差陷阱。',
      tip: '英文聽力聽到兩個時間點，立刻在心裡記下數字相減（7:30 - 7:15 = 15），別被單一出現的數字騙走！',
      mnemonic: '聽見時間別急選，前後相減算差值，關鍵名詞記心裡！'
    },
    {
      id: 'G8-ENG-02', subject: '英文', topic: '基本句型與時態', type1: '聽力題', listeningFirst: true,
      scenario: '放學後同學在便利商店結帳，店員詢問他是否需要塑膠袋與集點。',
      audioText: 'Clerk: Would you like a bag for your lunch box? Student: No, thanks. I brought my own shopping bag today because I want to help the earth.',
      transcript: 'Clerk: Would you like a bag for your lunch box?\nStudent: No, thanks. I brought my own shopping bag today because I want to help the earth.',
      question: 'Listen carefully! Why did the student say "No, thanks" to the clerk?',
      options: {
        A: 'Because he brought his own shopping bag.',
        B: 'Because he forgot to bring enough money.',
        C: 'Because he did not buy a lunch box today.',
        D: 'Because the store ran out of plastic bags.'
      },
      answer: 'A',
      feynman: '店員問要不要袋子，學生回 No, thanks 並說「I brought my own shopping bag（我自己帶了購物袋）」。brought 是 bring 的過去式！選 B、D 都是沒聽懂 brought 亂猜的常見誘答。',
      tip: '聽到 No, thanks 後面緊接的句子（尤其是 because / I brought...）幾乎就是答案核心原因！',
      mnemonic: '拒絕之後聽理由，brought 帶來記過去，抓準主詞不混淆！'
    },
    {
      id: 'G8-ENG-03', subject: '英文', topic: '進階文法', type1: '聽力題', listeningFirst: true,
      scenario: '週末氣象預報提到明天下午可能會下大雨，兩人正在討論社團野餐要不要延期。',
      audioText: 'Girl: What will we do if it rains tomorrow afternoon? Boy: If it rains, we will move our club picnic into the school gym instead of canceling it.',
      transcript: 'Girl: What will we do if it rains tomorrow afternoon?\nBoy: If it rains, we will move our club picnic into the school gym instead of canceling it.',
      question: 'Listen carefully! What will the club do if it rains tomorrow afternoon?',
      options: {
        A: 'They will have the picnic in the school gym.',
        B: 'They will cancel the picnic and go home early.',
        C: 'They will still eat outside in the heavy rain.',
        D: 'They will change the picnic to next Sunday.'
      },
      answer: 'A',
      feynman: '男生說「move our club picnic into the school gym instead of canceling it（把野餐移到學校體育館，而不是取消）」。注意 instead of 是「而不是」，選 B 就是聽到 cancel 沒聽懂前面的 instead of！',
      tip: '聽力出現 instead of（而不是）或 but（但是），答案永遠在「正面要做的那件事」，不是被排除的那件！',
      mnemonic: 'if 條件現代未，instead of 反轉鍵，聽懂取捨才拿分！'
    },
    {
      id: 'G8-ENG-04', subject: '英文', topic: '簡短對話聽力', type1: '聽力題', listeningFirst: true,
      scenario: '段考前一天，媽媽提醒妹妹不要滑手機太晚，要早點睡覺。',
      audioText: 'Mom: You have been looking at your phone for two hours. Did you finish reviewing your science notes? Girl: Yes, Mom! I finished them before dinner, and I am going to bed in ten minutes.',
      transcript: 'Mom: You have been looking at your phone for two hours. Did you finish reviewing your science notes?\nGirl: Yes, Mom! I finished them before dinner, and I am going to bed in ten minutes.',
      question: 'Listen carefully! When did the girl finish reviewing her science notes?',
      options: {
        A: 'Before dinner',
        B: 'In ten minutes',
        C: 'Two hours ago at school',
        D: 'After going to bed'
      },
      answer: 'A',
      feynman: '題目問的是 When（什麼時候完成自然筆記），女生清楚回答「I finished them before dinner（晚餐前就複習完了）」。選 B 是把「十分鐘後要去睡覺」套錯事件，選 C 是把「滑手機兩小時」混在一起了！',
      tip: '先看題目問哪件事（finish science notes），聽的時候只配對那個動詞後面的時間片語（before dinner）。',
      mnemonic: '先看題幹鎖動詞，人時地物對號坐，別把兩事混一鍋！'
    },
    {
      id: 'G8-ENG-05', subject: '英文', topic: '進階文法', type1: '聽力題', listeningFirst: true,
      scenario: '兩位同學在比較搭輕軌與騎腳踏車去圖書館哪一種比較方便。',
      audioText: 'Girl: Riding a bike to the library takes twenty minutes, but taking the light rail is faster and cooler on hot days. Boy: I agree! Let us take the light rail together.',
      transcript: 'Girl: Riding a bike to the library takes twenty minutes, but taking the light rail is faster and cooler on hot days.\nBoy: I agree! Let us take the light rail together.',
      question: 'Listen carefully! How are the two students going to the library?',
      options: {
        A: 'By taking the light rail',
        B: 'By riding their bikes',
        C: 'By walking for twenty minutes',
        D: 'By asking their parents to drive'
      },
      answer: 'A',
      feynman: '女生先提騎腳踏車要 20 分鐘，但用 but 轉折說搭輕軌（light rail）比較快又涼爽，男生說 I agree! Let us take the light rail（同意，一起搭輕軌）。記得英文對話裡「but 後面才是真正決定」！',
      tip: '聽到比較級（faster / cooler）加上結尾的 Let us / I agree，立刻鎖定最後達成共識的交通工具。',
      mnemonic: '對話見 but 看後半，agree 定案是真選，比較級裡藏線索！'
    },
    // 自然（國二理化：光與聲、熱、化學反應與酸鹼中和、電與磁）
    {
      id: 'G8-SCI-01', subject: '自然', topic: '熱',
      scenario: '媽媽在廚房煮湯時，同時把一支不鏽鋼湯匙和一支木頭湯匙插在滾燙的湯鍋裡，過了 3 分鐘後去拿。',
      question: '為什麼不鏽鋼湯匙的握柄會變得很燙，而木頭湯匙握柄卻幾乎不燙？',
      options: {
        A: '金屬的熱傳導能力遠比木頭好，熱量快速傳到握柄',
        B: '不鏽鋼湯匙自己會產生化學反應放出大量熱能',
        C: '熱湯的對流只會碰到金屬，完全不會接觸木頭',
        D: '木頭的比熱比金屬小，所以木頭溫度不會上升'
      },
      answer: 'A',
      feynman: '熱量就像接力賽跑：金屬裡的自由電子跑得飛快，一下就把鍋裡的熱「傳導」到手把；木頭是不良導體，熱量卡住傳不過去！選 D 把比熱講反了（比熱小反而容易升溫），選 B、C 則違背物理常識。',
      tip: '看到「固體握柄變燙、保溫材質」，優先聯想熱傳播三方式中的「傳導」：金屬快、木頭塑膠慢。',
      mnemonic: '固體傳熱靠傳導，金屬飛快木頭慢，比熱大小莫弄反！'
    },
    {
      id: 'G8-SCI-02', subject: '自然', topic: '光與聲',
      scenario: '夏天去游泳池玩時，小楷站在岸邊往下看，覺得池底看起來比實際深度還要淺，差點踩空。',
      question: '造成「泳池看起來比實際淺」的主要光學原理是什麼？',
      options: {
        A: '光從水中斜射進空氣時發生折射，偏離法線進入眼睛',
        B: '光在水面發生全反射，讓池底影像直接浮在水面上',
        C: '光沿直線前進不會偏折，只是水面反光造成錯覺',
        D: '光從水中進空氣時偏向法線，使池底看起來變高'
      },
      answer: 'A',
      feynman: '想像一台小車從泥巴路（水，走得慢）斜開進柏油路（空氣，走得快），先踏上柏油路的那顆輪子加速，車身就「偏離法線」轉彎！眼睛以為光走直線往回延伸，就把池底看淺了。選 D 把偏向／偏離法線搞反囉！',
      tip: '記住「水→空＝慢→快＝偏離法線」，從岸上看水中物體永遠變淺；從水裡看岸上物體則變高。',
      mnemonic: '水進空氣變快跑，偏離法線池變淺，反著看就變高遠！'
    },
    {
      id: 'G8-SCI-03', subject: '自然', topic: '化學反應與莫耳概念',
      scenario: '廚房熱水瓶用久了底部積滿白色碳酸鈣水垢，爸爸倒入食醋（含醋酸）浸泡，立刻冒出許多小氣泡，水垢也慢慢溶解。',
      question: '關於這個廚房除水垢過程的化學判斷，下列何者正確？',
      options: {
        A: '屬於化學變化，酸與碳酸鈣反應產生二氧化碳氣泡',
        B: '屬於物理變化，只是水垢溶解在食醋裡沒有新物質',
        C: '屬於酸鹼中和產生氧氣，能讓線香劇烈燃燒',
        D: '反應後溶液溫度必定大幅下降並析出食鹽結晶'
      },
      answer: 'A',
      feynman: '只要看到「產生新物質（二氧化碳氣泡）」就是貨真價實的化學變化！碳酸鈣（像貝殼、蛋殼、水垢）一遇到酸（醋酸、鹽酸）就會噗噗冒出二氧化碳（CO₂）。選 B 誤認只是溶解，選 C 把氣體記成氧氣了。',
      tip: '看到「碳酸鈣／蛋殼／大理石／水垢＋酸」，直接反射產生「二氧化碳 CO₂」，而且必定是化學變化。',
      mnemonic: '碳酸遇酸冒氣泡，新物生成化學變，氣體必是二氧化！'
    },
    {
      id: 'G8-SCI-04', subject: '自然', topic: '化學反應與莫耳概念',
      scenario: '小霖胃食道逆流不舒服，藥師給了含有碳酸氫鈉（弱鹼性）的胃藥，幫助減緩過多胃酸（鹽酸）造成的灼熱感。',
      question: '胃藥緩解胃酸過多的原理與酸鹼值變化，下列敘述何者正確？',
      options: {
        A: '屬於酸鹼中和反應，使胃中過低的 pH 值略微上升',
        B: '胃藥會讓胃液的 pH 值降到更接近 0，殺死多餘胃酸',
        C: '強鹼氫氧化鈉中和效果更快，因此最適合直接當胃藥',
        D: '酸鹼中和反應一定不會放出熱量，且只會產生水'
      },
      answer: 'A',
      feynman: '胃酸太酸代表 pH 值太低（約 1~2），吃下溫和的弱鹼胃藥去中和一部分氫離子，就能讓 pH 值往 7 靠近（上升）！絕對不能吃強鹼氫氧化鈉（選 C），那會直接灼傷食道，而且酸鹼中和本身是放熱反應！',
      tip: '記住 pH 數線：酸 < 7 < 鹼；「減弱酸性」＝ pH 往 7 方向「上升」，絕不是下降！',
      mnemonic: '胃酸太低補弱鹼，中和放熱 pH 升，強鹼傷身萬莫吞！'
    },
    {
      id: 'G8-SCI-05', subject: '自然', topic: '光與聲',
      scenario: '颱風來臨前，小宇看到窗外閃電亮起後，心中默數了 3 秒鐘才聽到雷聲轟隆響起（假設當時聲速約為 340 公尺／秒）。',
      question: '這道閃電發生的位置，距離小宇大約有多遠？',
      options: {
        A: '約 1020 公尺（340 × 3）',
        B: '約 510 公尺（340 × 3 ÷ 2）',
        C: '約 113 公尺（340 ÷ 3）',
        D: '約 340 公尺（雷聲與閃電同時抵達）'
      },
      answer: 'A',
      feynman: '光跑得超快幾乎 0 秒就到眼睛，聲音每秒跑 340 公尺，跑了 3 秒才到耳朵，所以距離 = 340 × 3 = 1020 公尺！注意這不是回聲（聲音沒有來回跑兩趟），選 B 是不小心當成回聲多除以 2 了！',
      tip: '聲速題先辨別「單程（打雷／槍聲）」還是「來回（回聲／聲納）」：單程直接 v×t，來回才要除以 2！',
      mnemonic: '先見閃電後聞雷，單程相乘莫除二，遇到回聲才折半！'
    },
    // 社會（國二：中國史、中國/東亞地理、公民法律與政治生活）
    {
      id: 'G8-SOC-01', subject: '社會', topic: '公民：法律',
      scenario: '14 歲的國二生小傑在網路拍賣社團想買一支二手無線耳機，未經父母同意就私自下單匯款 3000 元，事後發現被賣家封鎖。',
      question: '依我國民法規定，關於 14 歲小傑的購物契約效力與維權方式，下列何者正確？',
      options: {
        A: '屬限制行為能力人，非日常必需高額消費須經法定代理人承認才有效',
        B: '已滿 14 歲即為完全行為能力人，父母不得介入取消交易',
        C: '屬無行為能力人，連在超商買 20 元飲料都完全違法無效',
        D: '網路購物不受民法與刑法規範，只能自認倒楣無法報警'
      },
      answer: 'A',
      feynman: '我國民法已把成年降為 18 歲！7 歲以上未滿 18 歲的國中生是「限制行為能力人」：買文具飲料這種日常小額消費有效，但 3000 元高額網購沒經過爸媽同意，爸媽可以不承認！遇到詐騙更可以直接報警（165）！',
      tip: '民法年齡三段記熟：未滿 7 歲無行為、7~17 歲限制行為、滿 18 歲完全行為（成年）。',
      mnemonic: '七歲限制十八成，日常小額免簽名，高額交易問雙親！'
    },
    {
      id: 'G8-SOC-02', subject: '社會', topic: '中國地理概覽',
      scenario: '氣象主播指著東亞衛星雲圖說：「今年夏季東南季風特別強盛，為東亞與中國東部沿海帶來豐沛雨量，但西北內陸依然乾燥少雨。」',
      question: '造成中國「東南多雨、西北乾燥」降水空間分布的最主要因素是下列哪兩項？',
      options: {
        A: '距海遠近與地形阻擋水氣進入內陸',
        B: '緯度高低導致西北地區全年陽光不足',
        C: '西北地區人口過多消耗掉所有雨水',
        D: '洋流將太平洋海水直接灌入西北盆地'
      },
      answer: 'A',
      feynman: '夏季吹進來的暖濕海風從東南太平洋出發，一路往西北走越走離海越遠，半路還被高山高原擋住水氣，所以東南濕潤、西北就變沙漠草原了！選 B 把影響溫度的「緯度」和影響雨量的「距海遠近」混在一起囉。',
      tip: '地理因果記口訣：問「氣溫高低」先找緯度與高度；問「雨量多寡」先找距海遠近、季風與迎背風坡！',
      mnemonic: '溫看緯高雨看海，東南季風山阻擋，內陸水少成荒漠！'
    },
    {
      id: 'G8-SOC-03', subject: '社會', topic: '中國史',
      scenario: '歷史課討論古代絲路與海上貿易時，老師展示一張「宋代交子紙幣」與「泉州商港指南針」的復刻圖片。',
      question: '宋代之所以出現世界最早的紙幣「交子」，並帶動海外貿易繁榮，最主要反映出當時哪一項社會特色？',
      options: {
        A: '商業交易極度活絡，金屬貨幣攜帶不便而促成金融創新',
        B: '政府禁止民間使用銅錢與絲綢，強制全民改用紙張交易',
        C: '宋代已完全進入工業革命，工廠大量量產現代鈔票',
        D: '海外貿易僅靠駱駝商隊進行，因此完全不需要羅盤指南針'
      },
      answer: 'A',
      feynman: '想像當時四川商人做大生意，扛幾十公斤重鐵錢出門實在太累了！於是聰明的商人發明像支票一樣輕便的「交子」紙幣，加上指南針幫海船定位，讓宋代商業超興盛。選 C 把 18 世紀歐洲工業革命時空錯置到宋代了！',
      tip: '歷史題抓住「因果與時代背景」：宋代關鍵字＝商業發達、交子紙幣、市舶司、指南針航海。',
      mnemonic: '宋代商業超繁榮，鐵錢太重創交子，指南航海市舶興！'
    },
    {
      id: 'G8-SOC-04', subject: '社會', topic: '公民：法律',
      scenario: '同班同學因為吵架，氣急敗壞在 IG 限時動態公開貼出對方的本名、照片並用不雅字眼辱罵，吸引幾十人轉發。',
      question: '在公開社群平台辱罵同學，最可能同時觸犯刑法與民法上的哪一項責任？',
      options: {
        A: '刑法公然侮辱罪，以及民法侵害名譽權的損害賠償責任',
        B: '僅屬同學間開玩笑，只要 24 小時限動消失就完全免責',
        C: '因為未滿 18 歲，完全不會留下任何少年事件處理紀錄',
        D: '僅構成行政罰鍰，被害人不能請求民事精神賠償'
      },
      answer: 'A',
      feynman: '網路限動雖然 24 小時會消失，但只要「讓不特定多數人看得到」又罵人，就會構成刑法公然侮辱罪，還要負擔民事賠償（爸媽可能要負連帶責任），滿 12 歲以上還會依少年事件處理法移送少年法院！千萬別以為網路匿名沒事。',
      tip: '公民法律題分清「公然侮辱（罵髒話貶低人格）」vs「誹謗（捏造具體假事實）」，且網路公開貼文截圖就能當證據！',
      mnemonic: '網路公然罵人罪，限動截圖照樣追，刑責民賠雙上身！'
    },
    {
      id: 'G8-SOC-05', subject: '社會', topic: '台灣自然地理',
      scenario: '颱風警報發布時，新聞提醒：「颱風中心正從花蓮登陸，東部與山區慎防豪大雨，西南部沿海需注意引進西南氣流。」',
      question: '每逢颱風侵台，中央山脈常扮演關鍵角色，下列對台灣地形與颱風降雨的敘述何者正確？',
      options: {
        A: '高聳的中央山脈會破壞颱風結構，並使迎風坡產生顯著地形雨',
        B: '中央山脈會讓全台灣各地同時變成無風無雨的乾燥沙漠',
        C: '颱風登陸後因陸地摩擦增加，風速與強度必定持續增強',
        D: '颱風只會帶來災害，對台灣水庫蓄水沒有任何幫助'
      },
      answer: 'A',
      feynman: '中央山脈就像台灣的超強護國神山！颱風撞上高山會被削弱破壞，但水氣被迫沿山坡往上爬冷卻成雲，所以在迎風坡降下超大「地形雨」，同時也幫水庫補滿水！選 C 把登陸減弱講反成增強了。',
      tip: '台灣氣候題抓住「中央山脈南北走向」：擋颱風→削弱結構、迎風坡→地形雨、背風坡→焚風／較少雨。',
      mnemonic: '護國山脈擋颱風，迎風抬升地形雨，登陸摩擦勢必減！'
    }
  ];

  // 向下相容舊題庫：若雲端題目缺少 feynman / tip / mnemonic，自動依科目動態生成
  var subjectDefaultGuide = {
    '數學': {
      tip: '先圈出題目中的已知數據與單位，畫出簡圖或列出方程式，最後把正解代回題幹驗算合理性。',
      mnemonic: '圈數列式再畫圖，單位換算莫疏忽，答案代回穩拿分！'
    },
    '國文': {
      tip: '先鎖定題幹問的是「主旨、修辭或文意推論」，回到原文找證據句，刪去過度推論與絕對字眼選項。',
      mnemonic: '回文找證刪絕對，拆詞辨義抓主旨，語境對齊不踩雷！'
    },
    '英文': {
      tip: '先看疑問詞（Who/When/Why/How），抓準對話中的轉折詞（but / instead of）與動詞時態線索。',
      mnemonic: '先鎖疑問再聽鍵，轉折之後真答案，時態主詞要對齊！'
    },
    '自然': {
      tip: '先區分是「物理變化還是化學變化、哪個變因改變」，用生活實驗畫面回推公式與因果關係。',
      mnemonic: '先辨變因找因果，單位公式對號坐，生活畫面破迷思！'
    },
    '社會': {
      tip: '先抓題幹的時間、地點或身分條件（如年齡、地形、朝代），再對應課本核心制度或地理因果。',
      mnemonic: '人時地物先圈清，因果條件對課綱，張冠李戴全刪光！'
    }
  };

  // 75 單元互動圖表與各科解題策略對照表
  var chartMap = [
    { key: '光與聲', src: 'charts/light-sound.html', label: '光與聲圖表解析' },
    { key: '中國史', src: 'charts/china-history.html', label: '中國史時間軸圖表' },
    { key: '中國地理概覽', src: 'charts/china-geography.html', label: '中國地理地圖對照圖表' },
    { key: '字形字音字義', src: 'charts/unit-01.html', label: '字形字音字義圖表解析' },
    { key: '詞語運用', src: 'charts/unit-02.html', label: '詞語運用圖表解析' },
    { key: '修辭手法', src: 'charts/unit-03.html', label: '修辭手法圖表解析' },
    { key: '白話文閱讀', src: 'charts/unit-04.html', label: '白話文閱讀圖表解析' },
    { key: '文言文閱讀入門', src: 'charts/unit-05.html', label: '文言文閱讀入門圖表解析' },
    { key: '文言文閱讀進階', src: 'charts/unit-06.html', label: '文言文閱讀進階圖表解析' },
    { key: '現代散文閱讀', src: 'charts/unit-07.html', label: '現代散文閱讀圖表解析' },
    { key: '議論文閱讀', src: 'charts/unit-08.html', label: '議論文閱讀圖表解析' },
    { key: '語文知識統整', src: 'charts/unit-09.html', label: '語文知識統整圖表解析' },
    { key: '歷屆會考閱讀理解', src: 'charts/unit-10.html', label: '歷屆會考閱讀理解圖表解析' },
    { key: '文言文綜合', src: 'charts/unit-11.html', label: '文言文綜合圖表解析' },
    { key: '閱讀策略與長文判讀', src: 'charts/unit-12.html', label: '閱讀策略與長文判讀圖表解析' },
    { key: '基礎單字與片語', src: 'charts/unit-13.html', label: '基礎單字與片語圖表解析' },
    { key: '基本句型與時態', src: 'charts/unit-14.html', label: '基本句型與時態圖表解析' },
    { key: '簡短對話聽力', src: 'charts/unit-15.html', label: '簡短對話聽力圖表解析' },
    { key: '進階文法', src: 'charts/unit-16.html', label: '進階文法圖表解析' },
    { key: '閱讀理解（短文）', src: 'charts/unit-17.html', label: '閱讀理解（短文）圖表解析' },
    { key: '聽力（長對話）', src: 'charts/unit-18.html', label: '聽力（長對話）圖表解析' },
    { key: '會考閱讀長文', src: 'charts/unit-19.html', label: '會考閱讀長文圖表解析' },
    { key: '聽力綜合', src: 'charts/unit-20.html', label: '聽力綜合圖表解析' },
    { key: '文法綜合複習', src: 'charts/unit-21.html', label: '文法綜合複習圖表解析' },
    { key: '克漏字與篇章結構', src: 'charts/unit-22.html', label: '克漏字與篇章結構圖表解析' },
    { key: '整數的運算', src: 'charts/unit-23.html', label: '整數的運算圖表解析' },
    { key: '分數的運算', src: 'charts/unit-24.html', label: '分數的運算圖表解析' },
    { key: '一元一次方程式', src: 'charts/unit-25.html', label: '一元一次方程式圖表解析' },
    { key: '二元一次聯立方程式', src: 'charts/unit-26.html', label: '二元一次聯立方程式圖表解析' },
    { key: '二元一次方程式的圖形', src: 'charts/unit-27.html', label: '二元一次方程式的圖形圖表解析' },
    { key: '比與比例式', src: 'charts/unit-28.html', label: '比與比例式圖表解析' },
    { key: '一元一次不等式', src: 'charts/unit-29.html', label: '一元一次不等式圖表解析' },
    { key: '統計圖表', src: 'charts/unit-30.html', label: '統計圖表圖表解析' },
    { key: '生活中的幾何', src: 'charts/unit-31.html', label: '生活中的幾何圖表解析' },
    { key: '乘法公式與多項式', src: 'charts/unit-32.html', label: '乘法公式與多項式圖表解析' },
    { key: '平方根與畢氏定理', src: 'charts/unit-33.html', label: '平方根與畢氏定理圖表解析' },
    { key: '因式分解', src: 'charts/unit-34.html', label: '因式分解圖表解析' },
    { key: '一元二次方程式', src: 'charts/unit-35.html', label: '一元二次方程式圖表解析' },
    { key: '數列與級數', src: 'charts/unit-36.html', label: '數列與級數圖表解析' },
    { key: '一次函數', src: 'charts/unit-37.html', label: '一次函數圖表解析' },
    { key: '三角形的基本性質', src: 'charts/unit-38.html', label: '三角形的基本性質圖表解析' },
    { key: '四邊形', src: 'charts/unit-39.html', label: '四邊形圖表解析' },
    { key: '相似形', src: 'charts/unit-40.html', label: '相似形圖表解析' },
    { key: '圓', src: 'charts/unit-41.html', label: '圓圖表解析' },
    { key: '幾何與證明', src: 'charts/unit-42.html', label: '幾何與證明圖表解析' },
    { key: '二次函數', src: 'charts/unit-43.html', label: '二次函數圖表解析' },
    { key: '統計與機率', src: 'charts/unit-44.html', label: '統計與機率圖表解析' },
    { key: '生活中的立體圖形', src: 'charts/unit-45.html', label: '生活中的立體圖形圖表解析' },
    { key: '細胞', src: 'charts/unit-46.html', label: '細胞圖表解析' },
    { key: '生物體的構造與功能', src: 'charts/unit-47.html', label: '生物體的構造與功能圖表解析' },
    { key: '生態系', src: 'charts/unit-48.html', label: '生態系圖表解析' },
    { key: '遺傳', src: 'charts/unit-49.html', label: '遺傳圖表解析' },
    { key: '力與運動', src: 'charts/unit-50.html', label: '力與運動圖表解析' },
    { key: '熱', src: 'charts/unit-51.html', label: '熱圖表解析' },
    { key: '電與磁', src: 'charts/unit-53.html', label: '電與磁圖表解析' },
    { key: '化學反應與莫耳概念', src: 'charts/unit-54.html', label: '化學反應與莫耳概念圖表解析' },
    { key: '基本測量', src: 'charts/unit-55.html', label: '基本測量圖表解析' },
    { key: '物質世界', src: 'charts/unit-56.html', label: '物質世界圖表解析' },
    { key: '物質基本結構', src: 'charts/unit-57.html', label: '物質基本結構圖表解析' },
    { key: '岩石與地質', src: 'charts/unit-58.html', label: '岩石與地質圖表解析' },
    { key: '氣象', src: 'charts/unit-59.html', label: '氣象圖表解析' },
    { key: '海洋與天文', src: 'charts/unit-60.html', label: '海洋與天文圖表解析' },
    { key: '理化綜合複習', src: 'charts/unit-61.html', label: '理化綜合複習圖表解析' },
    { key: '台灣自然地理', src: 'charts/unit-62.html', label: '台灣自然地理圖表解析' },
    { key: '台灣人文地理', src: 'charts/unit-63.html', label: '台灣人文地理圖表解析' },
    { key: '台灣史入門', src: 'charts/unit-64.html', label: '台灣史入門圖表解析' },
    { key: '公民身分與社會組織', src: 'charts/unit-65.html', label: '公民身分與社會組織圖表解析' },
    { key: '世界史入門', src: 'charts/unit-67.html', label: '世界史入門圖表解析' },
    { key: '世界地理', src: 'charts/unit-68.html', label: '世界地理圖表解析' },
    { key: '國二公民', src: 'charts/unit-70.html', label: '國二公民圖表解析' },
    { key: '公民：政治', src: 'charts/unit-71.html', label: '公民：政治圖表解析' },
    { key: '公民：法律', src: 'charts/unit-72.html', label: '公民：法律圖表解析' },
    { key: '公民：經濟', src: 'charts/unit-73.html', label: '公民：經濟圖表解析' },
    { key: '公民：社會互動', src: 'charts/unit-74.html', label: '公民：社會互動圖表解析' },
    { key: '歷史地理綜合複習', src: 'charts/unit-75.html', label: '歷史地理綜合複習圖表解析' }
  ];

  var strategyChart = {
    '國文': { src: 'charts/strategy-chinese-reading.html', label: '國文找原文依據策略' },
    '英文': { src: 'charts/strategy-english-reading.html', label: '英文前後句線索策略' },
    '數學': { src: 'charts/strategy-math-method.html', label: '數學先畫圖策略' },
    '自然': { src: 'charts/strategy-science-method.html', label: '自然用數據策略' },
    '社會': { src: 'charts/strategy-social-method.html', label: '社會概念材料策略' }
  };

  global.JH_QUESTIONS_DATA = {
    builtinG8Bank: builtinG8Bank,
    subjectDefaultGuide: subjectDefaultGuide,
    chartMap: chartMap,
    strategyChart: strategyChart
  };
})(typeof window !== 'undefined' ? window : this);
