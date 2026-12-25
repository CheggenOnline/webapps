// Keep installed shortcuts in their original scope so their saved connection remains available.
if (navigator.standalone || matchMedia('(display-mode: standalone)').matches) {
  import('../../huset/app.js');
} else {
  location.replace(new URL('../../huset/', import.meta.url));
}
