# คู่มือ Build ไฟล์ `.apk` และติดตั้งลงจอ Android รถ (SOARFLY AC8227L + ELM327 v5.2.3)

> **เวอร์ชันล่าสุด:** `v5.2.3` (Build 9) • **ไฟล์ติดตั้งมาตรฐาน:** **`OBD2-Supercar-Cluster-v5.2.3.apk`**

---

## 1. วิธีดาวน์โหลดหรือสร้างไฟล์ `.apk` (เลือกทำวิธีใดวิธีหนึ่ง)

### วิธีที่ A: ดาวน์โหลดไฟล์พร้อมติดตั้งจาก GitHub Releases (ง่ายที่สุด)
1. เปิดหน้า GitHub Releases ของโปรเจกต์ `korn2525-debug/obd2-supercar-cluster`
2. ดาวน์โหลดไฟล์ **`OBD2-Supercar-Cluster-v5.2.3.apk`** (Release ล่าสุดที่มีป้าย `Latest`)

### วิธีที่ B: Build ผ่าน GitHub Actions (เมื่อแก้ไขโค้ดแล้วต้องการ Build ใหม่)
1. Push โค้ดทั้งหมดขึ้น Repository (หรือสร้าง Tag เวอร์ชัน เช่น `v5.2.3`)
2. เข้าแท็บ **Actions** บน GitHub → เลือก workflow ชื่อ **Build Android APK** → กด **Run workflow** (หรือรอให้รันอัตโนมัติ)
3. Workflow จะรันขั้นตอนตรวจสอบคุณภาพให้ครบอัตโนมัติ:
   - `Run JS Syntax & Unit Tests` (`node --check js/*.js` + `node --test tests/state.test.mjs`)
   - `Run Android Unit Tests & Lint` (`gradle testDebugUnitTest lintDebug --no-daemon`)
   - `Build Signed Release APK` (`gradle assembleRelease --no-daemon`)
4. เมื่อขึ้นเครื่องหมายถูกสีเขียว สามารถดาวน์โหลด Artifact **`OBD2-Supercar-Cluster-v5.2.3`** หรือดาวน์โหลดจากหน้า GitHub Releases ได้ทันที

### วิธีที่ C: Build ในเครื่องด้วย Android Studio
1. ติดตั้ง **Android Studio** (พร้อม Android SDK Platform 34 และ JDK 17)
2. ตรวจสอบว่าไฟล์เว็บล่าสุดถูก Sync เข้า `android-app/app/src/main/assets/` แล้ว (`index.html`, `cluster.css`, `js/*.js`)
3. เปิดโฟลเดอร์ `android-app` ใน Android Studio
4. รอ Gradle Sync เสร็จ แล้วสั่ง **Build → Generate Signed Bundle / APK → APK** (หรือรันคำสั่ง `gradle testDebugUnitTest lintDebug assembleRelease`)

---

## 2. วิธีติดตั้งลงจอรถ SOARFLY (1024×600, Android)
1. ก๊อปปี้ไฟล์ **`OBD2-Supercar-Cluster-v5.2.3.apk`** ใส่แฟลชไดรฟ์ **USB** (หรือดาวน์โหลดตรงผ่านเบราว์เซอร์บนจอรถ)
2. เสียบแฟลชไดรฟ์เข้าสาย **USB ของจอรถ**
3. เปิดแอป **ตัวจัดการไฟล์ (File Manager)** บนจอรถ → กดเลือกไฟล์ **`OBD2-Supercar-Cluster-v5.2.3.apk`**
4. หากระบบถามสิทธิ์ *ติดตั้งแอปที่ไม่รู้จัก (Install unknown apps)* ให้กด **อนุญาต** แล้วกด **ติดตั้ง (Install)**
5. **สิทธิ์เพิ่มเติมสำหรับ Android 10–15** (เพื่อให้ฟีเจอร์ v5.2 ทำงานครบ):
   - **Overlay / แสดงทับแอปอื่น**: เปิดใช้งานเมื่อแอปขอสิทธิ์ เพื่อใช้ **Mini HUD ลอยแบบ Foreground Service** ร่วมกับ Google Maps / แอปนำทาง
   - **การแจ้งเตือน (Notifications บน Android 13+)**: กด **อนุญาต** เพื่อให้ Foreground Service ของหน้าต่างลอยทำงานต่อเนื่องเสถียรและไม่ถูกระบบปิดกลางทาง

---

## 3. วิธีเชื่อมต่อ ELM327 (Bluetooth Classic / BLE / Wi-Fi) เข้ากับจอ SOARFLY
1. เสียบหัว **ELM327** เข้าพอร์ต OBD-II ของรถ แล้วบิดกุญแจ **ON** (หรือสตาร์ทเครื่อง)
2. เปิดแอป **OBD2 Supercar Cluster v5.2.3** บนจอรถ → เปิดเมนู **OBD2 / CAN**
3. **แบบสแกนในแอปโดยตรง (แนะนำสำหรับจอ AC8227L ที่หน้าตั้งค่าจอหา OBDII ไม่เจอ):**
   - เปิดสวิตช์ **Bluetooth** และ **Location (GPS)** ของจอรถ
   - แตะ **`📡 สแกน BT/BLE ในแอป`** เพื่อค้นหาทั้ง **Bluetooth Classic (`[BT]`)** และ **BLE 4.0 (`[BLE]`)** โดยไม่ต้องผ่านหน้า Bluetooth โรงงาน แล้วแตะเลือก **`OBDII`** เพื่อเชื่อมต่อทันที
4. **แบบ Bluetooth จับคู่ในระบบ:**
   - จับคู่กับ **`OBDII`** (หรือ `OBD2` / `V-LINK`) โดยใช้รหัส **`1234`** หรือ **`0000`** แล้วกด **`🔄 รายการจับคู่`**
5. **แบบ Wi-Fi** (ค่าเริ่มต้นมาตรฐาน `192.168.0.10:35000`):
   - เชื่อมต่อ Wi-Fi ของจอเข้ากับหัวอ่าน ELM327 Wi-Fi แล้วกดเชื่อมต่อโหมด Wi-Fi ในเมนู OBD2

### กรณีพิเศษบนจอ `AC8227L` (ถ้าจับคู่บลูทูธไม่ได้)
- เข้า **Factory Settings** ของจอ (รหัส **`000000`**) เพื่อเช็กเมนู Bluetooth/OBD ว่าเปิดอยู่หรือไม่
- แอปมีโหมด **Fallback Bluetooth (Insecure RFCOMM + Channel 1)** พร้อมระบบ **Link Timeout Watchdog** รีเชื่อมต่ออัตโนมัติ และหากเฟิร์มแวร์บลูทูธของจอ `AC8227L` ตัดโปรไฟล์ SPP ออกถาวร สามารถสลับใช้ **Wi-Fi ELM327** (`192.168.0.10:35000`) หรือ **USB ELM327** ในหน้าต่างเดียวกันได้ทันที

---

## 4. ฟีเจอร์หลักในเวอร์ชัน v5.2.3 และระบบอัปเดต OTA เลือกเวอร์ชันได้
- **OTA Version Picker (`☁ สำรอง & OTA`):** ดึงรายการเวอร์ชันทั้งหมดจาก GitHub Releases ให้เลือกอัปเดตหรือย้อนรุ่นได้ พร้อมตรวจสอบค่า **SHA-256** ก่อนติดตั้ง *(หากเลือกย้อนกลับเวอร์ชันเก่ากว่า แนะนำกด Export JSON สำรองค่า แล้วถอนการติดตั้งตัวเดิมก่อนลงไฟล์ที่โหลด)*
- **AC8227L Anti-Flicker (SW Render + CSS Needles):** ใช้เข็ม CSS แทนการขยับ SVG ทั้งหน้าปัดขณะเบิ้ลเครื่อง, รวมชุดข้อมูล Telemetry กันส่งถี่เกิน (45ms), และสลับไปใช้ Software Render อัตโนมัติ (หรือกดสลับผ่าน **`🛡 ภาพนิ่ง`**) เพื่อแก้ปัญหากระพริบขาวบนชิป Mali/AC8227L
- **สแกน BT/BLE ในแอป:** ค้นหาและเชื่อมต่อได้ทั้งหัวอ่าน **Bluetooth Classic (SPP)** และ **BLE 4.0** ภายในแอปโดยตรง
- **5 โหมดหน้าปัด**: `3-DIAL`, `TRACK`, `GRAPH`, `STEALTH`, `MINI` พร้อมหน้าต่างลอยแบบ Foreground Service (`specialUse`)
- **CAN Bus Sniffer & 2-Step Compare Wizard**: รองรับการสแกนเทียบ CAN ID แบบ 2 ขั้น เพื่อตั้งค่าไฟเลี้ยว (ซ้าย/ขวา/ฉุกเฉิน), เบรกมือ (`PARK`), และตำแหน่งเกียร์บนรถแต่ละคันได้เอง
- **Security Guard & Multi-Service**: ระบบเตือนเบรกมือเมื่อรถเคลื่อนที่, รายการแจ้งเตือนเช็กระยะหลายรายการ (5 รายการ), ประวัติการขับขี่ย้อนหลัง 20 ทริป พร้อมส่งออกเป็นไฟล์ CSV
- **ระบบอัปเดต OTA ปลอดภัย (`OtaUpdater`)**: ตรวจสอบเวอร์ชันใหม่จาก GitHub Releases ผ่าน **HTTPS เท่านั้น** (บังคับตรวจ Redirect และตรวจสอบค่า **SHA-256 Digest** ของไฟล์ APK ก่อนอนุญาตให้ติดตั้ง)

> ⚠️ **คำเตือนหลังจอดรถ**: หัวอ่าน ELM327 ราคาประหยัดบางรุ่นไม่มีระบบ Auto Sleep หากจอดรถทิ้งไว้หลายวันแนะนำให้ถอดหัวอ่านออกเพื่อป้องกันไฟแบตเตอรี่รถหมดครับ
