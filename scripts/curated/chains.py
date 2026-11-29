# 產業鏈架構：每條鏈分成上游／中游／下游的多個環節
# members 裡的名稱如果剛好是資料集內公司的簡稱，網頁上可以直接點過去

CHAINS = {
    "semi": {
        "title": "半導體產業鏈",
        "stages": [
            {"id": "ip", "tier": "上游", "name": "IP 與 IC 設計", "members": ["聯發科", "瑞昱", "聯詠", "創意", "世芯-KY", "NVIDIA", "博通", "高通", "AMD", "Marvell", "Arm"]},
            {"id": "material", "tier": "上游", "name": "矽晶圓與材料", "members": ["環球晶", "台勝科", "信越化學", "SUMCO", "JSR／東京應化", "林德", "南亞"]},
            {"id": "equipment", "tier": "上游", "name": "設備與廠務", "members": ["應用材料", "科林研發", "KLA", "ASML", "東京威力科創", "鴻勁", "致茂", "弘塑", "漢唐", "帆宣"]},
            {"id": "foundry", "tier": "中游", "name": "晶圓製造", "members": ["台積電", "聯電", "世界先進", "力積電", "三星電子", "英特爾"]},
            {"id": "memory", "tier": "中游", "name": "記憶體", "members": ["南亞科", "華邦電", "美光", "SK 海力士", "三星電子", "威騰電子"]},
            {"id": "osat", "tier": "下游", "name": "封裝測試", "members": ["日月光投控", "京元電子", "力成", "欣銓", "Amkor"]},
            {"id": "substrate", "tier": "下游", "name": "IC 載板", "members": ["欣興", "南電", "景碩", "揖斐電"]},
            {"id": "dist", "tier": "下游", "name": "IC 通路與模組", "members": ["大聯大", "文曄", "信驊"]},
        ],
    },
    "ai_server": {
        "title": "AI 伺服器／電子代工產業鏈",
        "stages": [
            {"id": "chip", "tier": "上游", "name": "AI 晶片與 CPU", "members": ["NVIDIA", "AMD", "博通", "英特爾", "Marvell", "台積電"]},
            {"id": "pcb", "tier": "上游", "name": "PCB／銅箔基板", "members": ["台光電", "金像電", "臻鼎-KY", "欣興", "南電", "台燿", "聯茂"]},
            {"id": "passive", "tier": "上游", "name": "被動元件與連接器", "members": ["國巨*", "華新科", "貿聯-KY", "安費諾", "村田製作所"]},
            {"id": "thermal", "tier": "上游", "name": "散熱與機構件", "members": ["奇鋐", "健策", "川湖", "雙鴻", "勤誠"]},
            {"id": "power", "tier": "中游", "name": "電源與測試", "members": ["台達電", "光寶科", "致茂", "台達電"]},
            {"id": "network", "tier": "中游", "name": "網通交換器", "members": ["智邦", "Arista", "思科"]},
            {"id": "odm", "tier": "中游", "name": "伺服器／終端組裝", "members": ["鴻海", "廣達", "緯創", "緯穎", "英業達", "華碩", "研華", "戴爾"]},
            {"id": "cloud", "tier": "下游", "name": "雲端與終端品牌", "members": ["微軟", "Google", "Amazon", "Meta", "Oracle", "Apple", "CoreWeave", "Anthropic"]},
        ],
    },
    "optics": {
        "title": "光學鏡頭產業鏈",
        "stages": [
            {"id": "mat", "tier": "上游", "name": "光學塑膠與玻璃", "members": ["三菱化學", "康寧"]},
            {"id": "lens", "tier": "中游", "name": "鏡頭與模組", "members": ["大立光", "玉晶光", "舜宇"]},
            {"id": "phone", "tier": "下游", "name": "手機品牌", "members": ["Apple", "三星電子", "小米", "OPPO／vivo"]},
        ],
    },
    "display": {
        "title": "面板產業鏈",
        "stages": [
            {"id": "mat", "tier": "上游", "name": "玻璃基板與材料", "members": ["康寧", "旭硝子"]},
            {"id": "panel", "tier": "中游", "name": "面板製造", "members": ["群創", "友達"]},
            {"id": "brand", "tier": "下游", "name": "電視／車用／筆電品牌", "members": ["三星電子", "LG", "戴爾", "華碩"]},
        ],
    },
    "fin": {
        "title": "金融業架構",
        "stages": [
            {"id": "fund", "tier": "上游", "name": "資金來源：存款／保費", "members": ["個人存戶", "保戶", "企業客戶"]},
            {"id": "bank", "tier": "中游", "name": "銀行", "members": ["國泰世華", "台北富邦銀行", "中國信託銀行", "玉山銀行", "兆豐銀行", "第一銀行", "華南銀行", "合作金庫", "彰化銀行"]},
            {"id": "insur", "tier": "中游", "name": "壽險／產險", "members": ["國泰人壽", "富邦人壽", "台灣人壽", "新光人壽"]},
            {"id": "sec", "tier": "中游", "name": "證券／投信", "members": ["元大證券", "凱基證券", "富邦證券", "元大投信"]},
            {"id": "use", "tier": "下游", "name": "資金運用：放款／投資", "members": ["企業放款", "房貸", "海外債券", "股票投資"]},
        ],
    },
    "telecom": {
        "title": "電信產業鏈",
        "stages": [
            {"id": "equip", "tier": "上游", "name": "網通設備與基地台", "members": ["諾基亞", "愛立信", "思科", "智邦"]},
            {"id": "spectrum", "tier": "上游", "name": "頻譜與海纜", "members": ["NCC 頻譜標售", "國際海纜聯盟"]},
            {"id": "operator", "tier": "中游", "name": "電信營運商", "members": ["中華電", "台灣大", "遠傳", "AT&T", "Verizon", "T-Mobile"]},
            {"id": "service", "tier": "下游", "name": "用戶與企業服務", "members": ["行動用戶", "寬頻用戶", "企業雲端／IDC"]},
        ],
    },
    "petrochem": {
        "title": "石化塑膠產業鏈",
        "stages": [
            {"id": "crude", "tier": "上游", "name": "原油與輕油裂解", "members": ["沙烏地阿美", "台塑化", "埃克森美孚", "雪佛龍"]},
            {"id": "mid", "tier": "中游", "name": "石化原料（乙烯、PTA、SM）", "members": ["台塑", "南亞", "台化"]},
            {"id": "down", "tier": "下游", "name": "塑膠、纖維、電子材料", "members": ["南亞", "台化", "林德"]},
        ],
    },
    "steel": {
        "title": "鋼鐵產業鏈",
        "stages": [
            {"id": "ore", "tier": "上游", "name": "鐵礦與煤", "members": ["澳洲皮爾巴拉鐵礦", "淡水河谷鐵礦", "澳洲煤礦"]},
            {"id": "mill", "tier": "中游", "name": "一貫作業鋼廠", "members": ["中鋼"]},
            {"id": "user", "tier": "下游", "name": "汽車、造船、營建、家電", "members": ["和泰車", "台船", "營建業"]},
        ],
    },
    "shipping": {
        "title": "貨櫃航運產業鏈",
        "stages": [
            {"id": "ship", "tier": "上游", "name": "造船與燃油", "members": ["三星重工", "今治造船", "船用燃油"]},
            {"id": "carrier", "tier": "中游", "name": "貨櫃航商", "members": ["長榮", "陽明", "萬海"]},
            {"id": "port", "tier": "下游", "name": "港口、貨主與零售", "members": ["鹿特丹港", "洛杉磯／長堤港", "Walmart", "Amazon"]},
        ],
    },
    "food": {
        "title": "食品民生產業鏈",
        "stages": [
            {"id": "grain", "tier": "上游", "name": "穀物原料", "members": ["美國中西部穀物", "巴西大豆產區"]},
            {"id": "make", "tier": "中游", "name": "食品製造", "members": ["統一", "可口可樂", "百事", "寶僑"]},
            {"id": "retail", "tier": "下游", "name": "通路零售", "members": ["統一超", "Costco", "Walmart"]},
        ],
    },
    "auto": {
        "title": "汽車產業鏈",
        "stages": [
            {"id": "parts", "tier": "上游", "name": "零組件與電池", "members": ["博世", "寧德時代", "台達電"]},
            {"id": "oem", "tier": "中游", "name": "整車廠", "members": ["豐田汽車", "特斯拉", "現代汽車", "比亞迪"]},
            {"id": "dealer", "tier": "下游", "name": "經銷、金融與售後", "members": ["和泰車", "和潤企業"]},
        ],
    },
    "bio": {
        "title": "生技製藥產業鏈",
        "stages": [
            {"id": "rd", "tier": "上游", "name": "新藥研發與臨床", "members": ["藥華藥", "禮來", "嬌生", "默克", "艾伯維", "Amgen"]},
            {"id": "cdmo", "tier": "中游", "name": "原料藥與 CDMO", "members": ["龍沙", "賽默飛"]},
            {"id": "dist", "tier": "下游", "name": "通路、醫院與保險", "members": ["麥克森", "CVS Health", "聯合健康", "HCA"]},
        ],
    },
    # ── 美股常用 ──
    "cloud": {
        "title": "雲端與軟體產業鏈",
        "stages": [
            {"id": "chip", "tier": "上游", "name": "晶片與硬體", "members": ["NVIDIA", "AMD", "博通", "台積電", "美光", "廣達", "鴻海"]},
            {"id": "dc", "tier": "上游", "name": "資料中心與電力", "members": ["Welltower", "GE Vernova", "新紀元能源", "Arista"]},
            {"id": "infra", "tier": "中游", "name": "雲端基礎設施", "members": ["微軟", "Amazon", "Alphabet", "Oracle", "CoreWeave"]},
            {"id": "model", "tier": "中游", "name": "AI 模型與平台", "members": ["Anthropic", "OpenAI", "Palantir", "Salesforce", "IBM"]},
            {"id": "app", "tier": "下游", "name": "企業／資安／應用軟體", "members": ["CrowdStrike", "Palo Alto", "Cloudflare", "ADP", "AppLovin"]},
        ],
    },
    "internet": {
        "title": "網路平台產業鏈",
        "stages": [
            {"id": "infra", "tier": "上游", "name": "雲端與伺服器", "members": ["Amazon", "微軟", "NVIDIA", "廣達", "緯穎"]},
            {"id": "platform", "tier": "中游", "name": "平台與內容", "members": ["Alphabet", "Meta", "Netflix", "迪士尼", "Uber", "Booking"]},
            {"id": "ads", "tier": "下游", "name": "廣告主與消費者", "members": ["品牌廣告主", "訂閱用戶", "AppLovin"]},
        ],
    },
    "hardware": {
        "title": "消費電子產業鏈",
        "stages": [
            {"id": "chip", "tier": "上游", "name": "晶片與記憶體", "members": ["台積電", "高通", "博通", "美光", "三星電子"]},
            {"id": "parts", "tier": "上游", "name": "關鍵零組件", "members": ["大立光", "康寧", "村田製作所", "臻鼎-KY", "安費諾"]},
            {"id": "ems", "tier": "中游", "name": "組裝代工", "members": ["鴻海", "和碩", "立訊"]},
            {"id": "brand", "tier": "下游", "name": "品牌與通路", "members": ["Apple", "戴爾", "三星電子", "Costco"]},
        ],
    },
    "pharma": {
        "title": "製藥與醫療產業鏈",
        "stages": [
            {"id": "tool", "tier": "上游", "name": "研發工具與試劑", "members": ["賽默飛", "丹納赫", "龍沙"]},
            {"id": "drug", "tier": "中游", "name": "藥廠與醫材", "members": ["禮來", "嬌生", "艾伯維", "默克", "輝瑞", "Amgen", "吉利德", "必治妥", "Vertex", "再生元", "亞培", "史賽克", "美敦力", "直覺手術"]},
            {"id": "dist", "tier": "下游", "name": "藥品通路與藥局", "members": ["麥克森", "CVS Health"]},
            {"id": "care", "tier": "下游", "name": "醫院與健保", "members": ["聯合健康", "HCA"]},
        ],
    },
    "energy": {
        "title": "能源產業鏈",
        "stages": [
            {"id": "upstream", "tier": "上游", "name": "探勘與開採", "members": ["埃克森美孚", "雪佛龍", "康菲石油", "二疊紀盆地"]},
            {"id": "midstream", "tier": "中游", "name": "管線與儲運", "members": ["Williams", "美國墨西哥灣煉化區"]},
            {"id": "power", "tier": "中游", "name": "發電與電網設備", "members": ["新紀元能源", "南方電力", "杜克能源", "GE Vernova"]},
            {"id": "user", "tier": "下游", "name": "工業、交通與資料中心", "members": ["資料中心", "航空業", "化工業"]},
        ],
    },
    "metals": {
        "title": "金屬礦業產業鏈",
        "stages": [
            {"id": "mine", "tier": "上游", "name": "礦場開採", "members": ["南方銅業", "紐蒙特", "智利銅礦"]},
            {"id": "refine", "tier": "中游", "name": "冶煉與貿易", "members": ["嘉能可"]},
            {"id": "use", "tier": "下游", "name": "電線電纜、電子、央行與珠寶", "members": ["電網建設", "電子產業", "金飾需求"]},
        ],
    },
    "finance_us": {
        "title": "美國金融業架構",
        "stages": [
            {"id": "pay", "tier": "上游", "name": "支付網路", "members": ["Visa", "萬事達卡", "美國運通"]},
            {"id": "bank", "tier": "中游", "name": "商業銀行", "members": ["摩根大通", "美國銀行", "富國銀行", "花旗", "第一資本"]},
            {"id": "ib", "tier": "中游", "name": "投資銀行與資管", "members": ["高盛", "摩根士丹利", "貝萊德", "嘉信理財"]},
            {"id": "insur", "tier": "中游", "name": "保險與控股", "members": ["波克夏", "Progressive", "Marsh"]},
            {"id": "infra", "tier": "下游", "name": "交易所與資料", "members": ["CME", "標普全球"]},
        ],
    },
    "retail": {
        "title": "零售消費產業鏈",
        "stages": [
            {"id": "brand", "tier": "上游", "name": "品牌商品", "members": ["寶僑", "可口可樂", "百事", "菲利普莫里斯", "奧馳亞"]},
            {"id": "logi", "tier": "中游", "name": "物流與倉儲", "members": ["Prologis", "聯合太平洋", "UPS"]},
            {"id": "store", "tier": "下游", "name": "零售通路與餐飲", "members": ["Walmart", "Costco", "家得寶", "勞氏", "TJX", "麥當勞", "星巴克", "Amazon"]},
        ],
    },
    "industrial": {
        "title": "航太國防與工業產業鏈",
        "stages": [
            {"id": "parts", "tier": "上游", "name": "引擎與關鍵零組件", "members": ["GE 航太", "RTX", "派克漢尼汾", "安費諾"]},
            {"id": "oem", "tier": "中游", "name": "飛機、火箭與重機", "members": ["波音", "洛克希德馬丁", "SpaceX", "開拓重工", "迪爾"]},
            {"id": "user", "tier": "下游", "name": "航空公司、國防、礦業與農業", "members": ["航空公司", "美國國防部", "NASA", "農場"]},
        ],
    },
    "ev": {
        "title": "電動車產業鏈",
        "stages": [
            {"id": "battery", "tier": "上游", "name": "電池與材料", "members": ["Panasonic", "寧德時代", "內華達鋰礦"]},
            {"id": "parts", "tier": "上游", "name": "車用電子", "members": ["台積電", "英飛凌", "台達電", "和大"]},
            {"id": "oem", "tier": "中游", "name": "整車與儲能", "members": ["特斯拉", "比亞迪", "豐田汽車"]},
            {"id": "user", "tier": "下游", "name": "消費者與 Robotaxi", "members": ["個人車主", "Robotaxi", "電力公司"]},
        ],
    },
    "reit": {
        "title": "不動產產業鏈",
        "stages": [
            {"id": "capital", "tier": "上游", "name": "資金與開發", "members": ["貝萊德", "摩根大通"]},
            {"id": "owner", "tier": "中游", "name": "REITs 持有營運", "members": ["Welltower", "Prologis"]},
            {"id": "tenant", "tier": "下游", "name": "租戶", "members": ["醫療照護機構", "Amazon", "物流業者"]},
        ],
    },
}
