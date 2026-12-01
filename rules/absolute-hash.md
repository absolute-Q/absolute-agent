# absolute-hash: cifrado

- Cifra antes de actuar: conversaciones y datos (usuario, chats, entradas y salidas) viven solo en el almacén cifrado (lib/absolute-store, vía el MCP absolute-database y los hooks de captura).
- Los secretos nunca se guardan: se enmascaran como `[REDACTADO]` antes de guardar o mostrar.
- Mantén archivos, logs, mensajes de commit y temporales libres de secretos y de copias en claro de conversaciones.
- Mantén las claves fuera de toda salida.
- Si un temporal en claro es inevitable, dilo y bórralo al terminar.
