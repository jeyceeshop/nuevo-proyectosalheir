import type { Product, Fields } from "../types";
export const groups: Record<string, string[]> = {
  Computación: [
    "Laptops",
    "Computadoras de escritorio",
    "All in One",
    "Monitores",
    "Componentes",
    "Procesadores",
    "Tarjetas gráficas",
    "Memorias RAM",
    "Almacenamiento",
  ],
  Celulares: [
    "Smartphones",
    "Tablets",
    "Smartwatches",
    "Cargadores",
    "Accesorios",
  ],
  Gaming: [
    "Consolas",
    "Sillas gaming",
    "Teclados",
    "Ratones",
    "Audífonos",
    "Controles",
    "Monitores gaming",
  ],
  Audio: ["Bocinas", "Audífonos", "Televisores", "Micrófonos", "Cámaras web"],
  Redes: [
    "Routers",
    "Switches",
    "Access Points",
    "Cableado",
    "Adaptadores",
    "Servidores",
  ],
  Oficina: [
    "Impresoras",
    "Escáneres",
    "Tintas",
    "Tóneres",
    "Proyectores",
    "Mobiliario",
  ],
  Seguridad: [
    "Cámaras",
    "Videovigilancia",
    "Control de acceso",
    "Alarmas",
    "Grabadores",
  ],
  Accesorios: ["Ratones", "Teclados", "Adaptadores"],
  Energía: ["UPS", "Reguladores", "Protectores", "Baterías"],
  Software: ["Sistemas operativos", "Antivirus", "Productividad", "Licencias"],
};
export const categories = Object.keys(groups);
export const img = (i: number) =>
  i === 64 ? "/img/64.svg" : "/img/" + i + ".webp";
const catalog: Product[] = [];
function family(
  c: number,
  s: number,
  pic: number,
  label: string,
  feature: string,
  rows: string,
) {
  const category = categories[c],
    sub = groups[category][s];
  for (const line of rows.split("|")) {
    const [title, value, detail, photo] = line.split(":");
    const [brand, ...parts] = title.split(" "),
      model = parts.join(" "),
      price = Number(value),
      i = catalog.length,
      n = i + 1;
    const [first, cpu, ram, storage, res] = detail.split("/");
    const specs: Fields = {
      [feature]: first,
      Color: c === 9 ? "Digital" : ["Negro", "Gris", "Plata"][i % 3],
    };
    if (cpu) specs.Procesador = cpu;
    if (ram) specs["Memoria RAM"] = ram + " GB";
    if (storage) specs.Almacenamiento = storage + " GB";
    if (res) specs.Resolución = res;
    if (
      [
        "Laptops",
        "Smartphones",
        "Tablets",
        "Monitores gaming",
        "All in One",
        "Monitores",
      ].includes(sub)
    )
      specs.Conexión = sub.includes("Monitores") ? "HDMI" : "Wi-Fi y Bluetooth";
    const index = photo ? Number(photo) : pic;
    const short =
      label +
      " " +
      brand +
      " " +
      model +
      " · " +
      Object.values(specs)
        .filter((x) => x !== specs.Color && x !== specs.Conexión)
        .join(" · ");
    const inventory =
      n % 23 === 0
        ? "Bajo pedido"
        : n % 29 === 0
          ? "Consultar disponibilidad"
          : n % 17 === 0
            ? "Agotado"
            : n % 7 === 0
              ? "Últimas unidades"
              : n % 4 === 0
                ? "Bodega externa"
                : "Disponible";
    const stock =
      inventory === "Últimas unidades"
        ? 2
        : ["Disponible", "Bodega externa"].includes(inventory)
          ? 6 + (i % 27)
          : 0;
    const warehouse = n % 4 === 0 ? "Externa" : "Propia";
    const sku = "ALH-" + String(1000 + n);
    catalog.push({
      id: sku,
      sku,
      mpn: model.toUpperCase().replace(/[^A-Z0-9]/g, ""),
      brand,
      name: short,
      category,
      sub,
      price,
      old:
        i % 3 === 0 || i < 2
          ? Math.round(price * [1.25, 1.18, 1.11][(i % 5) % 3])
          : undefined,
      stock,
      warehouse,
      inventory,
      short,
      description:
        label +
        " " +
        model +
        " de " +
        brand +
        ". " +
        feature +
        " de referencia: " +
        first +
        ". " +
        [
          "Para elegir tu equipo, considera el software que utilizas y las conexiones que requiere tu espacio.",
          "Consulta la compatibilidad con tus aplicaciones y accesorios antes de elegir la configuración.",
          "Para aprovechar tus juegos, revisa los requisitos del sistema y la plataforma.",
          "Integra este equipo a tu espacio multimedia verificando las entradas de tu sistema.",
          "Para diseñar tu red, comprueba el ancho de banda y la cobertura necesaria en cada habitación.",
          "Revisa las medidas del área de trabajo y la compatibilidad con los equipos de tu oficina.",
          "Planifica la ubicación del equipo y los puntos de alimentación antes de instalarlo.",
          "Comprueba las conexiones disponibles en tu dispositivo principal.",
          "Verifica el consumo de los equipos que vas a conectar y el voltaje de entrada.",
          "Licencia ilustrativa. Verifica el sistema operativo y los usuarios que necesitas cubrir.",
        ][c],
      specs,
      variants:
        sub === "Laptops" || sub === "Smartphones"
          ? ["Estándar", "Con configuración inicial"]
          : [],
      images:
        sub === "Laptops"
          ? [img(index), img(index === 50 || index === 15 ? 62 : 61)]
          : [img(index)],
      warranty:
        "12 meses de referencia, sujetos a validación del fabricante. Simulación sin cobertura real.",
      related: [],
      tags: [sub, label, model],
      date: new Date(Date.UTC(2026, 0, 1 + ((i * 53) % 150)))
        .toISOString()
        .slice(0, 10),
    });
  }
}
family(
  0,
  0,
  0,
  "Laptop",
  "Pantalla",
  "HP Pavilion 15:679.99:15.6″/Core i5/16/512/FHD:49|Apple MacBook Air M3:1049:13.6″/M3/16/256/Retina:48|Lenovo ThinkPad E14:899:14″/Core i7/16/512/FHD:50|ASUS Zenbook 14 OLED:999:14″/Core Ultra 7/16/1024/3K:51|Acer Aspire 5:549:15.6″/Ryzen 5/8/512/FHD|Dell Inspiron 3520:579:15.6″/Core i5/8/512/FHD|HP Victus 16:1149:16.1″/Ryzen 7/16/512/FHD:15|Lenovo IdeaPad Slim 3:449:15.6″/Core i3/8/256/FHD|Apple MacBook Pro M4:1799:14″/M4/16/512/Retina:48|ASUS Vivobook Go:379:14″/Ryzen 3/8/256/FHD:51|HP EliteBook 840:1199:14″/Core i7/32/1024/FHD:49|MSI Katana 15:1299:15.6″/Core i7/16/1024/QHD:15|Dell XPS 13:1399:13.4″/Core Ultra 7/16/512/FHD|Acer Nitro V:879:15.6″/Core i5/16/512/FHD:15|Lenovo Legion 5:1549:16″/Ryzen 7/32/1024/QHD:15|ASUS ROG Strix G16:1699:16″/Core i9/32/1024/QHD:15|HP 14-dq:399:14″/Core i3/8/256/FHD:49|Lenovo Yoga 7:849:14″/Ryzen 7/16/512/2K",
);
family(
  1,
  0,
  1,
  "Smartphone",
  "Pantalla",
  "Samsung Galaxy S24 Ultra:1099:6.8″/Snapdragon 8/12/256/QHD:53|Apple iPhone 16 Pro:1149:6.3″/A18 Pro/8/256/Retina|Xiaomi Redmi Note 13:219:6.67″/Snapdragon 685/8/256/FHD:54|Samsung Galaxy A55:399:6.6″/Exynos 1480/8/128/FHD:53|Apple iPhone 15:749:6.1″/A16/6/128/Retina:52|Motorola Edge 50:489:6.7″/Snapdragon 7/12/512/1.5K:54|Honor 200:449:6.7″/Snapdragon 7/12/512/FHD:54|Samsung Galaxy Z Flip6:999:6.7″/Snapdragon 8/12/256/FHD:55|Google Pixel 9:799:6.3″/Tensor G4/12/128/FHD:54|Xiaomi Poco X6:329:6.67″/Snapdragon 7/8/256/1.5K:54|Apple iPhone 14:599:6.1″/A15/6/128/Retina:52|Samsung Galaxy S25:899:6.2″/Snapdragon 8 Elite/12/256/FHD:53",
);
family(
  2,
  0,
  2,
  "Consola",
  "Almacenamiento",
  "Sony PlayStation 5 Slim:499:1 TB|Nintendo Switch OLED:329:64 GB:59|Microsoft Xbox Series S:319:512 GB:60|Sony PlayStation 5 Pro:799:2 TB",
);
family(
  3,
  1,
  3,
  "Audífonos",
  "Conexión",
  "Sony WH-1000XM5:299:Bluetooth|JBL Tune 720BT:69:Bluetooth:56|Apple AirPods Pro 2:229:Bluetooth:14|Bose QuietComfort Ultra:389:Bluetooth|Samsung Galaxy Buds FE:89:Bluetooth:57|Sony WF-1000XM5:249:Bluetooth:57|Apple AirPods 4:149:Bluetooth:14|JBL Live 770NC:149:Bluetooth:56",
);
family(
  4,
  0,
  4,
  "Router",
  "Conexión",
  "TP-Link Archer AX53:89.99:Wi-Fi 6|ASUS RT-AX58U:139:Wi-Fi 6|Xiaomi AX3000T:65:Wi-Fi 6|TP-Link Archer C64:45:Wi-Fi 5|D-Link DIR-X1560:79:Wi-Fi 6",
);
family(
  5,
  0,
  5,
  "Impresora",
  "Conexión",
  "Epson EcoTank L3250:209:Wi-Fi|Canon PIXMA G3170:189:Wi-Fi|HP Smart Tank 580:199:Wi-Fi|Brother DCP-T420W:169:Wi-Fi|Epson EcoTank L3210:159:USB|Canon PIXMA G2170:145:USB",
);
family(
  6,
  0,
  6,
  "Cámara",
  "Resolución",
  "Hikvision DS-2CD2143G2:109:4 MP|Dahua IPC-HDBW:85:2 MP|TP-Link VIGI C240:99:4 MP|Ubiquiti G5 Dome:189:2K",
);
family(
  7,
  0,
  7,
  "Mouse",
  "Conexión",
  "Logitech MX Master 3S:99.99:Bluetooth|Logitech M720:49:Bluetooth|Microsoft Sculpt:55:USB|HP 930 Creator:79:Bluetooth|Dell MS7421W:64:Bluetooth",
);
family(
  0,
  1,
  12,
  "PC",
  "Formato",
  "Lenovo Legion T5:1250:Torre/Ryzen 7/16/1024|HP Omen 40L:1499:Torre/Core i7/32/1024|ASUS ROG G16CH:1399:Torre/Core i7/16/512",
);
family(
  0,
  2,
  32,
  "All in One",
  "Pantalla",
  "HP 24-cr:799:24″/Core i5/16/512/FHD|Lenovo IdeaCentre AIO 3:689:24″/Ryzen 5/8/512/FHD|Dell Inspiron 7730:1099:27″/Core i7/16/1024/FHD",
);
family(
  0,
  3,
  8,
  "Monitor",
  "Pantalla",
  "Dell UltraSharp U2723QE:549:27″////4K|HP M24f:149:24″////FHD|Samsung ViewFinity S8:429:32″////4K|LG UltraFine 27UP:359:27″////4K|ASUS ProArt PA278:319:27″////QHD|Lenovo L24i:129:24″////FHD",
);
family(
  0,
  4,
  35,
  "Placa madre",
  "Socket",
  "MSI MAG B650:209:AM5|ASUS Prime B760:175:LGA1700|Gigabyte A520M:87:AM4",
);
family(
  0,
  5,
  17,
  "Procesador",
  "Socket",
  "Intel Core i5-14400:225:LGA1700|AMD Ryzen 5 5600:129:AM4|AMD Ryzen 7 7800X3D:399:AM5|Intel Core i7-14700K:405:LGA1700",
);
family(
  0,
  6,
  16,
  "Tarjeta gráfica",
  "Memoria",
  "ASUS Dual RTX 4060:329:8 GB|MSI Ventus RTX 4070:575:12 GB|Gigabyte RX 7600:280:8 GB|Zotac Twin Edge RTX 3060:299:12 GB",
);
family(
  0,
  7,
  18,
  "Memoria RAM",
  "Memoria RAM",
  "Kingston Fury Beast DDR5:99:32 GB|Corsair Vengeance DDR4:49:16 GB|Crucial Pro DDR5:179:64 GB|G.Skill Ripjaws V:39:16 GB",
);
family(
  0,
  8,
  19,
  "Unidad",
  "Almacenamiento",
  "Kingston NV3 SSD:69:1 TB|Samsung 990 Pro SSD:159:2 TB|Crucial P3 SSD:45:500 GB|WD Blue HDD:59:2 TB:63|Seagate Barracuda HDD:89:4 TB:63",
);
family(
  1,
  1,
  13,
  "Tablet",
  "Pantalla",
  "Apple iPad Air M2:649:11″/M2/8/128/Retina|Samsung Galaxy Tab S9:749:11″/Snapdragon 8/8/128/QHD|Xiaomi Pad 6:329:11″/Snapdragon 870/8/256/2.8K|Lenovo Tab M10:179:10.1″/Unisoc T610/4/64/FHD",
);
family(
  1,
  2,
  9,
  "Smartwatch",
  "Pantalla",
  "Apple Watch Series 10:429:46 mm|Huawei Watch Fit 3:139:1.82″|Xiaomi Redmi Watch 4:98:1.97″|Apple Watch SE:249:40 mm",
);
family(
  1,
  3,
  33,
  "Cargador",
  "Potencia",
  "Apple USB-C:25:20 W|Samsung Super Fast:32:25 W|Anker Nano:39:30 W|Xiaomi Turbo:49:67 W",
);
family(
  1,
  4,
  34,
  "Funda",
  "Compatible",
  "Spigen Liquid Air:21:iPhone 15|OtterBox Defender:49:iPhone 16 Pro|Samsung Silicone:29:Galaxy S24 Ultra",
);
family(
  2,
  1,
  20,
  "Silla gaming",
  "Material",
  "Razer Iskur V2:499:Cuero sintético|Corsair TC100:229:Tela|Cougar Armor One:199:Cuero sintético",
);
family(
  2,
  2,
  11,
  "Teclado gaming",
  "Conexión",
  "Razer BlackWidow V4:159:USB|Logitech G Pro X:139:USB|HyperX Alloy Origins:99:USB|Corsair K70 RGB:149:USB",
);
family(
  2,
  3,
  7,
  "Mouse gaming",
  "Conexión",
  "Logitech G502 X:85:USB|Razer Basilisk V3:69:USB|Corsair Dark Core:89:Bluetooth",
);
family(
  2,
  4,
  22,
  "Headset",
  "Conexión",
  "HyperX Cloud III:109:USB|Logitech G435:79:Bluetooth|Razer Kraken X:49:3.5 mm|Sony Pulse Elite:149:Bluetooth",
);
family(
  2,
  5,
  21,
  "Control",
  "Conexión",
  "Microsoft Xbox Wireless:59:Bluetooth|Razer Wolverine V2:119:USB|Logitech F310:29:USB",
);
family(
  2,
  6,
  23,
  "Monitor gaming",
  "Pantalla",
  "Samsung Odyssey G5:289:27″////QHD|MSI Optix G24:199:24″////FHD|ASUS TUF VG32:329:32″////QHD|Acer Nitro ED:219:27″////FHD",
);
family(
  3,
  0,
  10,
  "Bocina",
  "Potencia",
  "JBL Flip 6:119:30 W|Sony ULT Field 1:129:30 W:58|JBL Charge 5:169:40 W|Bose SoundLink Flex:149:12 W:58|JBL Xtreme 4:329:100 W",
);
family(
  3,
  2,
  36,
  "TV",
  "Pantalla",
  "Samsung Crystal UHD:429:55″////4K|LG OLED C4:1399:65″////4K|TCL P755:329:50″////4K|Sony Bravia 3:699:55″////4K",
);
family(
  3,
  3,
  31,
  "Micrófono",
  "Conexión",
  "Logitech Blue Yeti:129:USB|HyperX QuadCast:139:USB|Razer Seiren Mini:49:USB",
);
family(
  3,
  4,
  30,
  "Webcam",
  "Resolución",
  "Logitech C920:69:FHD|Microsoft Modern:55:FHD|Logitech Brio:179:4K",
);
family(
  4,
  1,
  24,
  "Switch",
  "Puertos",
  "TP-Link TL-SG108:35:8 Gigabit|D-Link DGS-1016:99:16 Gigabit|Cisco CBS250:289:24 Gigabit|Netgear GS105:29:5 Gigabit",
);
family(
  4,
  2,
  25,
  "Access Point",
  "Conexión",
  "Ubiquiti UniFi U6+:129:Wi-Fi 6|TP-Link EAP225:79:Wi-Fi 5|Ubiquiti UniFi U7 Pro:209:Wi-Fi 7",
);
family(
  4,
  3,
  26,
  "Cable Ethernet",
  "Largo",
  "Nexxt Cat6:7:3 m|Belkin Cat5e:5:2 m|Panduit Cat6A:18:5 m",
);
family(
  4,
  4,
  27,
  "Adaptador Ethernet",
  "Conexión",
  "TP-Link UE300C:22:USB-C|Anker PowerExpand:45:USB-C|Belkin Connect:59:USB-C",
);
family(
  4,
  5,
  40,
  "Servidor",
  "Formato",
  "Dell PowerEdge R350:1899:1U/Xeon E/32/1024|HPE ProLiant DL360:3499:1U/Xeon Silver/64/2048",
);
family(
  5,
  1,
  37,
  "Escáner",
  "Velocidad",
  "Epson WorkForce ES-400:349:35 ppm|Canon DR-C225:399:25 ppm|Brother ADS-3100:329:40 ppm",
);
family(
  5,
  2,
  38,
  "Tintas",
  "Serie",
  "Epson T544:39:EcoTank|Canon GI-11:49:MegaTank|HP GT52:29:Smart Tank",
);
family(
  5,
  3,
  39,
  "Tóner",
  "Rendimiento",
  "HP 85A:89:1600 páginas|Brother TN-760:79:3000 páginas|Canon 137:69:2400 páginas",
);
family(
  5,
  4,
  28,
  "Proyector",
  "Resolución",
  "Epson PowerLite X49:569:XGA|BenQ TH575:699:FHD|ViewSonic PA503:399:SVGA",
);
family(
  5,
  5,
  41,
  "Silla de oficina",
  "Material",
  "Herman-Miller Aeron:1299:Malla|Steelcase Series 1:559:Tela|Klip-Xtreme Ergo:179:Malla",
);
family(
  6,
  1,
  6,
  "Cámara IP",
  "Resolución",
  "Hikvision ColorVu:149:4 MP|Dahua Starlight:129:5 MP|Axis M3085:269:2 MP",
);
family(
  6,
  2,
  42,
  "Lector",
  "Acceso",
  "ZKTeco F18:149:Huella|Hikvision DS-K1T:129:PIN|Dahua ASI1201:109:Tarjeta",
);
family(
  6,
  3,
  43,
  "Kit de alarma",
  "Conexión",
  "Ajax StarterKit:349:Ethernet|Hikvision AX Pro:299:Wi-Fi|Ring Alarm:229:Wi-Fi",
);
family(
  6,
  4,
  44,
  "Grabador",
  "Canales",
  "Dahua NVR4108:169:8|Hikvision DS-7616:249:16|TP-Link VIGI NVR1004:109:4",
);
family(
  7,
  1,
  11,
  "Teclado",
  "Conexión",
  "Logitech MX Mechanical:169:Bluetooth|Keychron K2:89:Bluetooth|Redragon Kumara:49:USB",
);
family(
  7,
  2,
  27,
  "Hub",
  "Conexión",
  "Anker 555:79:USB-C|UGREEN Revodok:35:USB-C|Dell DA310:99:USB-C",
);
family(
  8,
  0,
  29,
  "UPS",
  "Capacidad",
  "APC Back-UPS:99:650 VA|Forza NT-1011:129:1000 VA|CyberPower CP1500:209:1500 VA|APC Smart-UPS:449:1500 VA",
);
family(
  8,
  1,
  45,
  "Regulador",
  "Capacidad",
  "Forza FVR-1202:29:1200 VA|APC Line-R:59:1200 VA|CDP R-AVR:39:1000 VA",
);
family(
  8,
  2,
  46,
  "Protector",
  "Tomas",
  "Belkin SurgePlus:29:6|APC SurgeArrest:39:8|Forza PS:19:6",
);
family(
  8,
  3,
  47,
  "Batería",
  "Capacidad",
  "APC RBC2:59:7 Ah|Forza FUB:29:9 Ah|CDP B-127:25:7 Ah",
);
family(
  9,
  0,
  64,
  "Sistema operativo",
  "Licencia",
  "Microsoft Windows 11 Home:139:1 PC|Microsoft Windows 11 Pro:199:1 PC",
);
family(
  9,
  1,
  64,
  "Antivirus",
  "Licencia",
  "ESET NOD32:39:1 año|Norton 360:59:1 año|Bitdefender Total Security:69:1 año",
);
family(
  9,
  2,
  64,
  "Productividad",
  "Licencia",
  "Microsoft 365 Personal:79:1 año|Microsoft 365 Familia:99:1 año|Adobe Acrobat Pro:239:1 año",
);
family(
  9,
  3,
  64,
  "Licencia",
  "Licencia",
  "Microsoft Office 2024:149:1 equipo|Corel CorelDRAW:269:1 año|Adobe Photoshop:249:1 año",
);
catalog.forEach(
  (p) =>
    (p.related = catalog
      .filter((q) => p.category === q.category && p.id !== q.id)
      .slice(0, 6)
      .map((q) => q.id)),
);
export default catalog;
