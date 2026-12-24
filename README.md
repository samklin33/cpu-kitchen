# CPU 熱炒店

一間其實是處理器的台式熱炒店。單子一直來，客人一直催，你是新來的店長：先看廚房爛在哪，再決定錢花在哪。六關各講一個計算機組織的概念，最後有一間自由廚房，可以打開各種升級，讓同一批客人再來一次，比誰快。

打烊後還有第二章「一人宵夜攤」：只剩火哥一個人，要顧電話、四桌客人和一把鍋子，五關講嵌入式和作業系統。

玩：https://samklin33.github.io/cpu-kitchen/

## 怎麼開

直接用瀏覽器打開 `index.html`。沒有建置步驟，也不用裝東西。唯一的外連是 Google Fonts，連不到會改用系統字型。

跑測試（Node 18 以上）：

```bash
node --test test/*.test.js
```

## 對照表

| 熱炒店 | 處理器 |
|---|---|
| 一張單 | 一道指令 |
| 醬碟 | 暫存器 |
| 接單、備料、開炒、拿料、上菜 | IF、ID、EX、MEM、WB 五級管線 |
| 等上一道的醬 | data hazard |
| 醬直接遞給下一鍋 | forwarding（EX/MEM→EX、MEM/WB→EX 兩條路） |
| 自己重排單子 | instruction scheduling，解 load-use hazard |
| 檯面、冰箱、對街市場 | L1、L2、主記憶體（1、6、30 拍） |
| 蔥蒜搶同一格、兩格隨便放、整箱搬 | conflict miss、2-way set associative、cache line |
| 猜熟客要不要再一杯 | 分支預測（not-taken、1-bit、2-bit 飽和計數器） |
| 做到一半倒進廚餘桶 | pipeline flush |
| 料齊的先炒，照順序上菜 | out-of-order execution、in-order commit |
| 出菜台 | reorder buffer |
| 開第二條線 | 2-wide superscalar（不是多核心） |

### 一人宵夜攤

| 宵夜攤 | 嵌入式／作業系統 |
|---|---|
| 火哥 | 一顆 MCU（單核心） |
| 每隔幾拍回頭看電話 | 輪詢 polling |
| 鈴響才放下鍋子 | 中斷 interrupt，進出各 1 拍 |
| 每桌做幾拍就換人、洗鍋 | round-robin、時間片、context switch |
| 里長等鍋，大叔一直插隊 | priority inversion |
| 借牌子 | priority inheritance |
| 炒麵等鏟、炒米粉等鍋 | deadlock，解法是固定 lock 順序 |
| 老闆娘多久沒聽到就打電話 | watchdog timer |

## 程式怎麼分

- `js/stall-sim.js`：宵夜攤的五個小模擬和關卡文字；`js/stall.js` 只負責播放。
- `js/sim.js`：逐拍模擬器，不碰畫面。暫存器和記憶體的值是真的在算，猜錯的單也真的被抓進來再倒掉。
- `js/levels.js`：菜單、關卡、目標拍數。
- `js/art.js`、`js/scene.js`：把每一拍的狀態演出來，不決定任何時間。
- `js/main.js`、`js/sound.js`：遊戲流程和音效。
- `test/`：手算案例、關卡拍數，以及隨機程式和逐張直譯的結果比對。

## 簡化了什麼

- 只有七種指令：加、減、乘、load、store、兩種條件跳躍。乘法在 EX 佔 3 拍，其他 1 拍。
- 抓指令永遠不會 miss。L1、L2 都只管資料。
- 循序核心遇到 cache miss 會整條停住。L2 固定 16 條 line、4-way，兩層都用 LRU。
- store 走理想的 write buffer，不讓任何人等；髒資料寫回的時間沒算。
- 分支在 EX 揭曉，猜錯浪費 2 拍。猜「要」的時候假設已經知道要跳去哪，等於 BTB 永遠命中。
- 亂序核心每拍只能發出一個記憶體操作，最多 4 個 load 同時在路上；load 要等前面的 store 都知道位址才走。結果匯流排沒有塞車，也沒有例外和中斷。
- 第一關「一個人包好幾站」是用來講工作切得平不平均，不是真的重新設計一顆 3 級管線的 CPU。
- 30 拍的市場比真實的 DRAM 近很多，不然你會等到睡著。這裡只算拍數，沒有模擬時脈會不會因此變慢。
- 宵夜攤只有單核心，沒有 DMA、巢狀中斷和優先權上限（priority ceiling）。電話那關的「漏一通罰 20 拍」是自己訂的。測試另外用 1000 組隨機來電檢查「中斷比輪詢快」。
- 每一拍「被誰拖住」只歸給一個主要原因，是粗略的分類。
