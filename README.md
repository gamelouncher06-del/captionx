# CAPTIONX AI (server version)

Asli auto caption: video ki awaaz Whisper large-v3-turbo (Groq) se word-by-word text banti hai, har word ke time ke saath.
API key sirf server par rehti hai.

## 1. Key banao (free)
console.groq.com par account banao -> API Keys -> Create. Free tier me card nahi lagta. Key `gsk_...` jaisi dikhti hai.
(Pehle ye OpenAI whisper-1 par tha. OpenAI ne use deprecate kiya hai aur wo Feb 2027 me API se hat jayega, isliye ab Groq default hai.)

## 2. Computer par chalao
1. Node.js 18+ install karo.
2. `.env.example` ko `.env` naam do, `STT_API_KEY=` ke aage key paste karo.
3. `npm install` phir `npm start`, aur http://localhost:3000 kholo.

## 3. Internet par daalo (Render)
1. Files GitHub repo me upload karo (`.env` nahi).
2. render.com -> New -> Blueprint -> repo chuno. `STT_API_KEY` poochega, wahan key daalo.
3. Kuch minute baad Render ka link milega (xxx.onrender.com). Free plan par server 15 minute idle rehne par so jaata hai, aur pehli baar kholne me lagbhag 1 minute lagta hai. Paid plan par ye nahi hota.

## 4. Free limits (aapka kharcha bachane ke liye)
- `MAX_SECONDS` (default 120): isse lambi video par auto caption nahi.
- `FREE_DAILY_JOBS` (default 5): ek visitor din me itne auto captions bana sakta hai. Ye basic guard hai, pakka nahi.
- Groq free tier ka apna total limit hai (din me kuch ghante audio, sab visitors milakar). Traffic badhe to Groq ka paid plan lo; turbo model ka price Groq ke pricing page par dekho (likha hai lagbhag $0.04 per hour audio).

## 5. Ads se kamai (Google AdSense)
Zaroori baatein:
- **Apna domain chahiye.** onrender.com jaise free subdomain par AdSense approve nahi karta. Domain kisi registrar se kharidte hain (saal ka kharcha alag-alag hota hai). Render ki "Custom Domains" setting me jodo.
- Site par Privacy Policy, About aur Contact hona chahiye. Ye `public/privacy.html`, `terms.html`, `about.html` me hain. **[BRACKETS] me apna naam, email aur date bharo** aur apne desh ke hisaab se check karo.
- Google ko original, kaam ka content chahiye. Approval pakka nahi hota, rejection ho sakta hai.
- Europe se visitors aayein to Google consent message maangta hai (AdSense me Privacy & messaging).
- Approval ke baad AdSense se do cheezein lo: Publisher ID (`ca-pub-...`) aur ek ad unit ka slot number. Render me Environment variables daalo: `ADSENSE_CLIENT` aur `ADSENSE_SLOT`. Site apne aap `/ads.txt` banati hai aur homepage par do jagah ads dikhati hai. Editor aur dashboard me ads kabhi nahi aate.
- Kamai traffic par depend karti hai. Koi guarantee nahi.

## 6. Apna poster aur video ad lagana
Folder `public/ads/` me:
1. Poster ki image rakho (jaise `poster.jpg`, chaudi banner jaisi, 1200x300 achhi rehti hai) aur video ad `ad.mp4` (chhota, 15-30 second, file size kam rakho).
2. `config.example.json` ko dekho aur `config.json` me apni file ke naam, sponsor ka link, aur `skipAfter` (kitne second baad Skip dikhe) likho. `config.json` khali `{}` ho to koi ad nahi dikhta.
3. Poster homepage par dikhta hai. Video ad **har export par** chalta hai: export ke saath hi ad chalta hai, aur download button ad khatam ya skip hone ke baad khulta hai. Dono par "Ad" likha aata hai. Editor aur dashboard me poster nahi aata.
4. Agar AdSense bhi lagaya hai to poster pehli jagah par aur AdSense baaki jagah par dikhega.

Dhyan rakho: video ad aapke server se chalta hai, to bandwidth use hota hai (Render free plan ki apni limit hai). Bhaari ho to chhota rakho. Sponsor ka content kaanoon ke hisaab se theek hona chahiye aur Privacy page me ads ka zikr rehna chahiye.

## 7. Apna Instagram card (follower badhane ke liye)
1. Apni photo `public/profile/me.jpg` naam se rakho (square crop achhi lagti hai).
2. `public/profile/profile.example.json` dekho aur `public/profile/profile.json` me apna naam, Instagram handle (bina @), chhota bio, photo aur link likho.
3. `profile.json` khali `{}` ho to card nahi dikhta. Card homepage par dikhta hai aur footer me aapka @handle aata hai. Button Instagram par naye tab me khulta hai.

## 8. Follow karne par hi Auto caption (gate)
`profile.json` me `"gate": true` ho to Auto caption ka button tabhi dikhta hai jab visitor "Follow on Instagram" dabakar "I have followed" dabaye. Ek baar karne par browser yaad rakhta hai, dobara nahi poochta.
**Dhyan rakho:** Instagram sabko ye dekhne nahi deta ki koi follow karta hai ya nahi, isliye ye bharose par chalta hai, pakka check nahi hai. Koi chahe to bina follow kiye bhi dabakar unlock kar sakta hai. Aapka kharcha daily limit se hi bachta hai (section 4). Gate hatana ho to `"gate": false` likho.
Neeche "My Instagram" section aapki public profile Instagram ke official embed se dikhata hai. Profile public honi chahiye, aur ye Instagram se load hota hai (privacy page me likha hai). Ye mere yahan test nahi ho paya kyunki Instagram tak internet nahi tha.

## Files
- `server.js`: upload leta hai, ffmpeg se awaaz nikalta hai, speech API ko bhejta hai
- `public/`: app (`index.html`) aur policy pages
