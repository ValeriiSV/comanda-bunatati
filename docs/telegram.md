# Telegram — Bunătăți Manager
1. Creează botul în @BotFather cu /newbot.
2. În Cloudflare Pages → comanda-bunatati → Settings → Variables and Secrets (Production), adaugă TELEGRAM_BOT_TOKEN (secret) și TELEGRAM_WEBHOOK_SECRET (secret, 32–256 caractere alfanumerice, _ sau -, generat aleator). Nu pune tokenul în GitHub sau în chat.
3. Publică din nou aplicația dacă setările o cer, apoi autentifică-te în Manager → Setări → Conectează botul.
4. Deschide botul privat și trimite /id. Configurează TELEGRAM_ADMIN_CHAT_ID (ID numeric) în Cloudflare Production și republică dacă este necesar.
5. În Manager apasă Trimite test. /admin și /sumar răspund numai în chatul autorizat.
6. /sumar citește ultima statistică publică, nu solduri individuale. Botul nu trimite automat notificări despre comenzi în această versiune.

## Meniuri separate
- `/start`, `/help` și `/meniu` trimit meniul de client (catalog și starea comenzii) tuturor conversațiilor private în afară de chatul administratorului.
- În `TELEGRAM_ADMIN_CHAT_ID` aceleași comenzi deschid meniul de administrare: Manager, Comenzi, Plăți, Ridicare și Finanțe. Linkurile Manager cer în continuare autentificare.
- Rolul este stabilit de ID-ul chatului privat, nu de comanda tastată sau numele afișat. Mesajele de grup sunt ignorate.

## Informații direct în Telegram
- Colegii folosesc `/catalog`, `/catalog 2`, `/cauta caju`, `/program`, `/status CMD-A1B2C3`. Starea publicată nu include numele, telefonul, suma sau produsele comenzii.
- Administratorul vede `/sumar` fără configurare Firebase suplimentară. Când accesul privat este activ, `/comenzi`, `/detalii CMD-A1B2C3`, `/plati`, `/ridicare` și `/finante` citesc runda activă. Nu modifică documente, nu trimit notificări automate și nu includ numere de telefon.
- Pentru acces privat: creează în Firebase Authentication un utilizator separat Email/Password cu parolă aleatorie (nu folosi contul Manager). Adaugă în Firestore documentul privat `telegramAccess/reader` cu câmpul text `uid` egal cu UID-ul acelui utilizator. Publică regulile actualizate după verificarea diferențelor față de regulile live. Adaugă în Cloudflare Production `TELEGRAM_FIREBASE_READER_EMAIL`, `TELEGRAM_FIREBASE_READER_PASSWORD`, `TELEGRAM_FIREBASE_READER_UID` ca secrete și republică Pages. Verifică `/comenzi` din chatul privat autorizat. Pentru revocare, dezactivează utilizatorul și elimină documentul de autorizare.

## Asistent conversațional gratuit
Scrie direct în română, cu sau fără diacritice: „Cât costă 500 g caju și 1 kg migdale?”, „Ce pot lua de 200 lei?”, „Când se închide runda?”, „Câte kg mai lipsesc?”. Botul folosește catalogul curent, validează unitățile și pasul produsului, semnalează ambiguitatea și nu plasează comenzi. Calculul este estimativ. Pragul folosește numai statisticile publicate pentru aceeași rundă; afișează ultima actualizare.
- „Cât am de achitat?” sau „Comenzile mele” solicită verificarea propriului contact și prezintă soldul și stările proprii.
- Administrator: „Cine nu a achitat?” /datorii, „Lista pentru furnizor” /furnizor, „Rest de încasat” /finante. Centralizările sunt estimative și doar pentru citire.
- Logica de intenții funcționează fără serviciu AI cu plată, iar acțiunile de notificare rămân manuale.
