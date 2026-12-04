# Marcador Paintball

App web (PWA) para llevar las partidas de un campo de paintball desde un celular: temporizador con bocina, marcador por equipos, estadísticas por jugador, MVP, ranking e historial.

## Funciones
- **4 modos de juego**: Eliminación (al mejor de N rondas), Captura la bandera (meta de capturas), Rey de la colina (tiempo de control de zona) y Escolta VIP (papeles alternados por ronda).
- **Temporizador para el árbitro**: cuenta regresiva de 3 s, bocina de inicio y fin, aviso al quedar 1 minuto, pitidos en los últimos 10 s, +1 min de tiempo extra, vibración y pantalla siempre encendida.
- **Jugadores de hoy**: eliges a los presentes (existentes o nuevos), su marcadora del día con un toque (guardadas por jugador; las de Mi perfil cuentan para tu jugador), el tipo (Speedball, Magfed, Woodsball) y el modo (Semi/Auto). Quitarle el check a alguien lo deja fuera de esa partida sin perder sus datos. La lista se conserva entre partidas.
- **De 2 a 4 equipos** con nombre y color. **🎲 Sorteo balanceado**: prueba miles de repartos y elige al azar entre los más parejos. Con datos de ranking empareja primero los puntos, luego las automáticas y la potencia de fuego, luego los tipos; sin datos, automáticas/potencia y luego tipos. Potencia por defecto (editable en Más): Magfed 1/2, Woodsball 1.5/2.5, Speedball 2/3 (semi/auto). Escolta VIP solo con 2 equipos.
- **Registro en vivo**: toca a un jugador para anotar a quién eliminó, si fue eliminado o si capturó la bandera. Detecta cuando un equipo se queda sin jugadores y propone el ganador de la ronda. **Deshacer** la última acción.
- **Resultado** con MVP automático, tabla por jugador, bitácora y **Revancha** con los mismos equipos.
- **Ranking** (podio y tabla) y **perfil** por jugador: partidas, % de victorias, eliminaciones, E/M, capturas, MVP.
  Puntos: 1 por jugar, 3 por victoria, 1 por empate, 1 por eliminación, 3 por captura, 2 por MVP.
- **Tiempo de recarga** entre rondas o partidas para cargar aire y pintura (pantalla completa, avisos y bocina).
- **Mi perfil** (pestaña Perfil):
  - **Marcadoras** con plan de servicio por jornadas de juego y/o meses (avisa lo que llegue primero), botón "Hecho hoy", historial de servicios con notas y costo. La marcadora activa suma una jornada sola el día que juegas una partida registrada.
  - **Claude busca el manual**, de dos formas: **copiar y pegar** con la app de Claude (sin costo extra con el plan Pro/Max: la app copia la pregunta, abre Claude y lee la respuesta pegada) o **automática** con llave de API. Ambas con instrucciones paso a paso en Más → Conexión con Claude. Detalles de la automática: al agregar una marcadora (marca + modelo), Claude busca en internet el manual oficial y propone los intervalos de servicio, el lubricante y recomendaciones, con enlaces a las fuentes. Usa la API de Claude (`claude-opus-5-5` + búsqueda web) con la llave del usuario, guardada solo en el dispositivo (Más → Conexión con Claude) y excluida de los respaldos.
  - **Tanques**: aviso de prueba hidrostática y fin de vida útil (fibra de carbono, 15 años).
  - **Loadouts** con checklist antes de jugar (lista base de careta, tanque, mags, loader…), varios loadouts y reinicio.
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
- `profile.js`: Mi perfil, marcadoras y servicios, consulta a Claude, tanques y loadouts.
- `styles.css`, `index.html`, `manifest.webmanifest`, `sw.js` e íconos PNG (logo de Peras Recon).
