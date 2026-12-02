# ESP32 Firmware OTA - Web per Vercel

Projecte senzill per allotjar `firmware.bin` i servir-lo amb les capçaleres adequades per a actualitzacions OTA d'ESP32.

## Estructura

```text
web/
├── firmware.bin      # Binari compilat de l'ESP32 (substitueix aquest fitxer)
├── index.html        # Pàgina amb enllaç de descàrrega
├── package.json      # Metadades del projecte (opcional)
├── vercel.json       # Capçaleres HTTP per a /firmware.bin
└── README.md
```

## Desplegar a Vercel

1. Substitueix `web/firmware.bin` pel teu binari compilat real de l'ESP32.
2. Ves a [vercel.com/new](https://vercel.com/new).
3. Arrossega i deixa anar la carpeta `web` (o importa el repositori i selecciona `web` com a directori arrel).
4. Publica el projecte.

## Ruta OTA

Un cop desplegat, el firmware estarà disponible a:

```text
https://<el-teu-projecte>.vercel.app/firmware.bin
```

La resposta inclou:

- `Content-Type: application/octet-stream`
- `Content-Disposition: attachment; filename="firmware.bin"`
- `Cache-Control: no-store, no-cache, must-revalidate`
- `Access-Control-Allow-Origin: *`

## Prova local

Pots provar-ho localment amb qualsevol servidor estàtic, per exemple:

```bash
npx serve .
```

> Nota: `vercel.json` configura les capçaleres a Vercel. En un servidor estàtic local, les capçaleres poden no ser exactament les mateixes.
