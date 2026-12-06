# Peras App

App web (PWA) para llevar las partidas de un campo de paintball desde un celular: temporizador con bocina, marcador por equipos, estadísticas por jugador, MVP, ranking e historial.

## Funciones
- **4 modos de juego**: Eliminación (al mejor de N rondas), Captura la bandera (meta de capturas), Rey de la colina (tiempo de control de zona) y Escolta VIP (papeles alternados por ronda).
- **Guía de instalación**: abierta en el navegador del celular, muestra el paso a paso para iPhone (Safari) o Android (Chrome, con botón de instalar directo), con aviso de que en iPhone lo de Safari no pasa a la app instalada. En computadora muestra un código QR (generado en la app) para abrirla en el celular.
- **Bienvenida**: 1) código del grupo, 2) elegirse de la lista del equipo (o crear su perfil), 3) marcadoras.
- **Planes de servicio precargados** (`plans.js`) para Planet Eclipse EMF100, Tippmann TMC / TMC Elite, Tippmann TiPX y Empire Mini GS, sacados de los manuales oficiales, marcando qué intervalo viene del manual y cuál es práctica común.
- **Tiempo y rondas a elegir**: tiempo por ronda (o de la partida) de 2 a 60 min o **Sin límite**, y número de rondas o **Sin límite**. Sin límite de tiempo el reloj cuenta hacia arriba y la ronda termina solo al tocar *Gana ronda* / *Ronda empatada* (en Captura y Rey de la colina, al tocar *Terminar partida*). Sin límite de rondas, la partida sigue hasta tocar *Terminar partida*.
- **Temporizador para el árbitro**: cuenta regresiva de 3 s, bocina de inicio y fin, aviso al quedar 1 minuto, pitidos en los últimos 10 s, +1 min de tiempo extra, vibración y pantalla siempre encendida.
- **Jugadores de hoy**: eliges a los presentes (existentes o nuevos), su marcadora del día con un toque (guardadas por jugador; las de Mi perfil cuentan para tu jugador), el tipo (Speedball, Magfed, Woodsball) y el modo (Semi/Auto). Quitarle el check a alguien lo deja fuera de esa partida sin perder sus datos. La lista se conserva entre partidas.
- **De 2 a 4 equipos** con nombre editable y color fijo (Rojo, Azul, Verde, Amarillo, en ese orden). **🎲 Sorteo balanceado**: prueba miles de repartos y elige al azar entre los más parejos. Con datos de ranking empareja primero los puntos, luego las automáticas y la potencia de fuego, luego los tipos; sin datos, automáticas/potencia y luego tipos. Potencia por defecto (editable en Más): Magfed 1/2, Woodsball 1.5/2.5, Speedball 2/3 (semi/auto). Escolta VIP solo con 2 equipos.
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
- `profile.js`: Mi perfil, marcadoras y servicios, consulta a Claude, tanques, loadouts y bienvenida.
- `catalog.js` y `plans.js`: marcas/modelos y planes de servicio precargados.
- `sync.js`: grupo en línea (Supabase). `install.js`: guía de instalación y código QR.
- `styles.css`, `index.html`, `manifest.webmanifest`, `sw.js` e íconos PNG (logo de Peras Recon).

## Grupo en línea (Supabase)

Comparte **jugadores, partidas confirmadas y ranking** entre los celulares del equipo. Todo sigue funcionando sin señal; se sincroniza al haber internet.

- **Para conectarse se necesita perfil** (Perfil → tu jugador): así cada quien aparece en Jugadores con sus marcadoras.
- **Configuración (una vez):** en Supabase, activar *Authentication → Allow anonymous sign-ins* y correr `supabase/schema.sql` en *SQL Editor*. Crea las tablas y las reglas de seguridad (RLS): solo quien entró con el código del grupo lee y escribe, y solo el admin de cada partida confirma reportes.
- **Más → Grupo en línea:** la primera persona crea el grupo con un código (mín. 6 caracteres); los demás se unen con ese código. Al unirse, los jugadores con el mismo nombre se fusionan y se ofrece subir lo que había solo en el celular.
- **Partida con código:** al iniciar una partida, el celular del admin genera un código de 5 caracteres. Quien tenga internet (p. ej. en el hotspot del admin) se une desde *Partida → Unirme con código* y reporta *Eliminé a…* / *Me eliminaron*. Si el tirador y la víctima coinciden se confirma solo; si no, llega a la bandeja del admin (✓ / ✕). La recarga del admin aparece en los celulares de los jugadores.
- **Potencia de fuego del grupo:** en grupo, todos los celulares usan la misma tabla de potencia (tipo × semi/auto) para el sorteo. Solo el dueño la edita en *Más → Potencia de fuego*; si está sin señal, se sube al reconectar. Para los demás aparece bloqueada. Fuera del grupo, cada celular usa la suya.
- **Perfiles protegidos:** cada perfil queda ligado al celular que lo eligió como "yo" (se reclama solo al sincronizar). Solo ese celular cambia su nombre, sus marcadoras o lo borra; los demás solo pueden elegir con qué marcadora juega en la partida. Los invitados sin perfil los edita cualquiera. La regla está en la base de datos (trigger `players_guard`). El dueño del grupo puede **🔓 Liberar** un perfil (p. ej. alguien que se registró en Safari y luego instaló la app) o **🗑 Eliminarlo**.
- **Sincronización:** solo baja lo que cambió desde la última vez. Con la app a la vista revisa cada 30 s; en segundo plano, con la pantalla apagada o durante una partida en vivo, no.
- **Cambiar el código del grupo:** solo quien creó el grupo ve *Más → Grupo en línea → Cambiar código*. Opcionalmente saca a todos los demás, que vuelven a entrar con el código nuevo (no se borra ningún dato).
- **Subir resultados:** al terminar, el admin revisa y toca *Confirmar y subir*; sin señal queda en cola y se sube al reconectar.
- Mi perfil (marcadoras, tanques, loadouts) y la llave de Claude se quedan en cada celular.
