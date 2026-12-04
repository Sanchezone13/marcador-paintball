# Marcador Paintball

App web (PWA) para llevar las partidas de un campo de paintball desde un celular: temporizador con bocina, marcador por equipos, estadísticas por jugador, MVP, ranking e historial.

## Funciones
- **4 modos de juego**: Eliminación (al mejor de N rondas), Captura la bandera (meta de capturas), Rey de la colina (tiempo de control de zona) y Escolta VIP (papeles alternados por ronda).
- **Temporizador para el árbitro**: cuenta regresiva de 3 s, bocina de inicio y fin, aviso al quedar 1 minuto, pitidos en los últimos 10 s, +1 min de tiempo extra, vibración y pantalla siempre encendida.
- **Equipos**: nombre y color editables, asignación de jugadores y botón **Equilibrar** (reparto en serpiente por puntos de ranking).
- **Registro en vivo**: toca a un jugador para anotar a quién eliminó, si fue eliminado o si capturó la bandera. Detecta cuando un equipo se queda sin jugadores y propone el ganador de la ronda. **Deshacer** la última acción.
- **Resultado** con MVP automático, tabla por jugador, bitácora y **Revancha** con los mismos equipos.
- **Ranking** (podio y tabla) y **perfil** por jugador: partidas, % de victorias, eliminaciones, E/M, capturas, MVP.
  Puntos: 1 por jugar, 3 por victoria, 1 por empate, 1 por eliminación, 3 por captura, 2 por MVP.
- Datos guardados en el dispositivo (localStorage), con **respaldo** descargable y restaurable.

## Uso local
Sin dependencias ni compilación. Abre `index.html`, o sírvelo para activar el modo sin conexión:

```
npx serve .
```

## Publicar en GitHub Pages
1. Una sola vez: `gh auth login` (GitHub CLI).
2. Publica (la primera vez crea el repositorio y activa Pages; después sube los cambios):
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\deploy.ps1 "mensaje del cambio"
   ```
3. Abre `https://<tu-usuario>.github.io/marcador-paintball/` en Chrome → menú ⋮ → **Instalar app** / **Agregar a pantalla principal** (en iPhone: Safari → Compartir → Agregar a inicio).

## Archivos
- `app.js`: modos, lógica de partida, vistas y almacenamiento.
- `styles.css`, `index.html`, `manifest.webmanifest`, `sw.js` e íconos PNG (logo de Peras Recon).
