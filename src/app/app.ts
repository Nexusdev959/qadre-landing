import { Component, DestroyRef, ElementRef, HostListener, afterNextRender, afterRenderEffect, inject, signal, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';

// API de Qadre: en local apunta al servidor de desarrollo
export const POS_APK_URL = (globalThis as any).QADRE_POS_APK_URL ?? 'https://media.qadre.net/apps/qadre-pos-1.apk';

export const API_URL = ['localhost', '127.0.0.1'].includes(globalThis.location?.hostname ?? '')
  ? 'http://localhost:3000/api/v1'
  : 'https://api.qadre.net/api/v1';

export interface PlanItem {
  id: string;
  name: string;
  badge?: string;
  recommended?: boolean;
  desc: string;
  priceMonthly: number;
  features: string[];
  excluded?: string[];
  cta: string;
  ctaClass: string;
}

// true = incluido, false = no incluido, texto = incluido con ese alcance
export interface CompareGroup {
  title: string;
  rows: { label: string; values: (boolean | string)[] }[];
}

const CONTACT_TYPE_NOTES: Record<string, string | undefined> = {
  mixto: 'Vende productos y atiende con citas (Ambos).',
  event_rental_dj: 'Negocio de DJ, sonido y renta para eventos.',
};

// Guía paso a paso de una función; los nombres de menús y botones son los de la app
export interface Guide {
  id: string;
  title: string;
  /** Plan desde el que está disponible. */
  plan: string;
  steps: string[];
  /** Id de un video de YouTube con el paso a paso; si existe, se muestra encima de los pasos. */
  video?: string;
}

export interface FaqItem {
  id: number;
  question: string;
  answer: string;
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  // Mobile Nav
  readonly mobileMenuOpen = signal<boolean>(false);

  // Billing Cycle (monthly / annual)
  readonly billingCycle = signal<'monthly' | 'annual'>('annual');

  // FAQ Accordion
  readonly activeFaq = signal<number | null>(0);

  // Theme (light / dark); initial value is set by the inline script in index.html
  readonly theme = signal<'light' | 'dark'>('dark');

  // Navbar compact state and current section for nav highlight
  readonly scrolled = signal<boolean>(false);
  readonly activeSection = signal<string>('');

  readonly year = new Date().getFullYear();

  // Desktop shows one entry per group; groups with several items open a menu with a short preview of each section
  readonly navGroups = [
    {
      label: 'Producto',
      items: [
        { id: 'proposito', label: '¿Para qué sirve?', desc: 'Qué resuelve Qadre en tu negocio y por qué lo necesitas.' },
        { id: 'funciones', label: 'Funciones', desc: 'Ventas, inventario, fiados, catálogo digital y más.' },
        { id: 'tiempos', label: 'Puesta en marcha', desc: 'Te registras, aprobamos tu tienda y empiezas a vender.' },
      ],
    },
    { label: 'Planes', items: [{ id: 'planes', label: 'Planes', desc: 'Precios por etapa de tu negocio, sin permanencia.' }] },
    {
      label: 'Ayuda',
      items: [
        { id: 'guias', label: 'Guías', desc: 'Aprende cada función paso a paso, tal como la verás en la app.' },
        { id: 'faq', label: 'Preguntas', desc: 'Todo lo que necesitas saber antes de empezar.' },
        { id: 'contacto', label: 'Contacto', desc: 'Escríbenos o pide una demostración.' },
      ],
    },
  ];
  readonly navItems = this.navGroups.flatMap((g) => g.items);

  // Sliding pill in the desktop nav: follows the cursor, rests on the current section
  readonly indicator = signal<{ left: number; width: number } | null>(null);
  private readonly navLinks = viewChild<ElementRef<HTMLElement>>('navLinks');

  readonly segments = [
    'Tiendas de barrio', 'Barberías', 'Salones de belleza', 'Tecnología', 'Ropa y calzado',
    'Ferreterías', 'Droguerías', 'Spas', 'Panaderías', 'Consultorios', 'Papelerías', 'Talleres', 'DJ y sonido',
  ];

  private readonly sanitizer = inject(DomSanitizer);

  constructor() {
    const destroyRef = inject(DestroyRef);
    // Runs after the .active classes are rendered, so the pill lands on the new section while scrolling
    afterRenderEffect(() => {
      this.activeSection();
      this.snapIndicator();
    });
    afterNextRender(() => {
      this.theme.set(document.documentElement.dataset['theme'] === 'light' ? 'light' : 'dark');
      this.onScroll();

      if (typeof IntersectionObserver !== 'undefined') {
        // Reveal-on-scroll: add .in once an element enters the viewport
        const reveal = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (e.isIntersecting) {
              e.target.classList.add('in');
              reveal.unobserve(e.target);
            }
          }
        },
        { threshold: 0.12, rootMargin: '0px 0px -8% 0px' },
      );
      document.querySelectorAll('.reveal').forEach((el) => reveal.observe(el));

      // Highlight the nav link of the section in the middle of the screen
      const spy = new IntersectionObserver(
        (entries) => {
          for (const e of entries) if (e.isIntersecting) this.activeSection.set(e.target.id);
        },
        { rootMargin: '-45% 0px -50% 0px' },
      );
      this.navItems.forEach((n) => {
        const el = document.getElementById(n.id);
        if (el) spy.observe(el);
      });

      destroyRef.onDestroy(() => {
          reveal.disconnect();
          spy.disconnect();
        });
      }
    });
  }

  moveIndicator(e: Event) {
    const el = e.currentTarget as HTMLElement;
    this.indicator.set({ left: el.offsetLeft, width: el.offsetWidth });
  }

  snapIndicator() {
    const el = this.navLinks()?.nativeElement.querySelector<HTMLElement>(':scope > a.active, :scope > .nav-group:has(.nav-trigger.active)');
    this.indicator.set(el?.offsetWidth ? { left: el.offsetLeft, width: el.offsetWidth } : null);
  }

  isGroupActive(items: { id: string }[]) {
    return items.some((i) => i.id === this.activeSection());
  }

  @HostListener('window:scroll')
  onScroll() {
    this.scrolled.set(window.scrollY > 12);
    if (window.scrollY < 300) this.activeSection.set('');
  }

  toggleTheme() {
    const next = this.theme() === 'dark' ? 'light' : 'dark';
    const apply = () => {
      document.documentElement.dataset['theme'] = next;
      this.theme.set(next);
    };
    try {
      localStorage.setItem('qadre-theme', next);
    } catch {}
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    if (doc.startViewTransition) doc.startViewTransition(apply);
    else apply();
  }

  // Contact Form Model
  contactData = {
    name: '',
    business: '',
    type: 'productos',
    phone: '',
    email: '',
    message: '',
    website: '', // campo trampa para bots, oculto
    terms: false, // consentimiento previo y expreso conforme a Ley 1581 de 2012
  };

  readonly contactStatus = signal<'idle' | 'sending' | 'sent' | 'error'>('idle');
  readonly contactError = signal<string>('');
  readonly privacyModalOpen = signal<boolean>(false);

  // Planes y límites: deben coincidir con qadre_api/src/common/plans/plans.ts
  readonly plans: PlanItem[] = [
    {
      id: 'emprendedor',
      name: 'Emprendedor',
      desc: 'Para empezar a vender organizado sin pagar nada.',
      priceMonthly: 0,
      features: [
        'Punto de venta al detal y mayorista, con caja por turnos',
        'Hasta 150 ventas al mes',
        'Inventario hasta 50 productos con alertas de stock bajo',
        'Agenda de citas (negocios de servicios)',
        'Tickets en imagen y PDF para WhatsApp',
        '1 usuario',
        '3 pósters de marketing al mes',
      ],
      excluded: ['Catálogo digital y reservas en línea', 'Excel para el contador', 'Fiados y prefacturas', 'Control de asistencia'],
      cta: 'Crear cuenta gratis',
      ctaClass: 'btn-secondary',
    },
    {
      id: 'pro',
      name: 'Pro',
      badge: 'MÁS POPULAR',
      recommended: true,
      desc: 'Para vender sin límites, recibir pedidos por catálogo y fiar con control.',
      priceMonthly: 29900,
      features: [
        'Todo lo del plan Emprendedor',
        'Ventas y productos ilimitados',
        'Catálogo digital con pedidos por WhatsApp y reservas en línea',
        'Panel de pedidos con seguimiento para el cliente',
        'Excel de renta para el contador',
        'Hasta 3 usuarios (gerente, supervisor, colaborador)',
        'Fiados y créditos con comprobante de abono',
        'Prefacturas con QR y medios de pago',
        '30 pósters de marketing al mes',
      ],
      excluded: ['Control de asistencia'],
      cta: 'Elegir Pro',
      ctaClass: 'btn-primary',
    },
    {
      id: 'total',
      name: 'Negocio Total',
      badge: '15 DÍAS GRATIS',
      desc: 'Para equipos con turnos: todo sin límites y control de asistencia.',
      priceMonthly: 59900,
      features: [
        'Todo lo del plan Pro',
        'Usuarios ilimitados',
        'Control de asistencia: entradas, salidas y novedades',
        'Reporte de horas trabajadas con recargos',
        '100 pósters de marketing al mes',
      ],
      cta: 'Probar 15 días gratis',
      ctaClass: 'btn-secondary',
    },
  ];

  // Comparison matrix; columns follow the order of `plans`
  readonly compareGroups: CompareGroup[] = [
    {
      title: 'Ventas y caja',
      rows: [
        { label: 'Punto de venta (POS)', values: [true, true, true] },
        { label: 'Venta al detal y mayorista con tope de descuento', values: [true, true, true] },
        { label: 'Ventas al mes', values: ['Hasta 150', 'Ilimitadas', 'Ilimitadas'] },
        { label: 'Apertura y cierre de caja por turnos', values: [true, true, true] },
        { label: 'Tickets en imagen y PDF para WhatsApp', values: [true, true, true] },
        { label: 'Devoluciones y cambios', values: [true, true, true] },
      ],
    },
    {
      title: 'Inventario, catálogo y marketing',
      rows: [
        { label: 'Productos en inventario', values: ['Hasta 50', 'Ilimitados', 'Ilimitados'] },
        { label: 'Catálogo digital con pedidos por WhatsApp', values: [false, true, true] },
        { label: 'Panel de pedidos con seguimiento para el cliente', values: [false, true, true] },
        { label: 'Resultados del catálogo: visitas y contactos', values: [false, true, true] },
        { label: 'Pósters de marketing al mes', values: ['3', '30', '100'] },
      ],
    },
    {
      title: 'Clientes y cobros',
      rows: [
        { label: 'Fiados y créditos con comprobante de abono', values: [false, true, true] },
        { label: 'Prefacturas con QR y medios de pago', values: [false, true, true] },
      ],
    },
    {
      title: 'Equipo y servicios',
      rows: [
        { label: 'Usuarios', values: ['1', 'Hasta 3', 'Ilimitados'] },
        { label: 'Agenda de citas (negocios de servicios)', values: [true, true, true] },
        { label: 'Reservas en línea desde el catálogo', values: [false, true, true] },
        { label: 'Eventos: cotizaciones, equipos y anticipos (DJ y renta)', values: [true, true, true] },
        { label: 'Control de asistencia y novedades', values: [false, false, true] },
      ],
    },
    {
      title: 'Finanzas',
      rows: [
        { label: 'Gastos y balance del mes', values: [true, true, true] },
        { label: 'Excel de renta para el contador', values: [false, true, true] },
      ],
    },
  ];

  // Nombres de menús y botones verificados contra apps/qadre_web/lib/src/screens del repo Qadre
  readonly guides: Guide[] = [
    {
      id: 'vender',
      title: 'Abrir caja y vender',
      plan: 'Todos los planes',
      steps: [
        'Entra a Ventas. Si la caja está cerrada, toca "Abrir caja" y escribe la base inicial: el efectivo con el que empiezas el turno.',
        'En la pestaña Vender, busca el producto y tócalo para agregarlo a la venta. Puedes cambiar la vista entre cuadrícula, compacta y lista.',
        'Toca "Cobrar", deja la venta en Detal o cámbiala a Mayorista y elige cómo pagó el cliente: efectivo, tarjeta o transferencia.',
        'Confirma la venta. Las existencias de cada producto se descuentan solas.',
        'Envía el ticket por WhatsApp o descárgalo. Todas tus ventas quedan en la pestaña Historial.',
        'Al terminar el turno abre la caja desde Ventas, escribe el efectivo contado y toca "Cerrar caja": Qadre te muestra lo esperado y la diferencia.',
      ],
    },
    {
      id: 'mayorista',
      title: 'Venta mayorista',
      plan: 'Todos los planes',
      steps: [
        'En Ajustes › Negocio define hasta qué descuento puede dar tu equipo sin pedirte permiso y toca "Guardar tope".',
        'En Ventas agrega los productos, toca "Cobrar" y elige "Mayorista".',
        'Toca el precio de un producto para cambiarlo. Aplica solo a esa venta y queda registrado con el nombre de quien la hizo.',
        'Si el descuento pasa el tope, toca "Autorizar una venta" en Ajustes › Negocio, elige hasta cuánto autorizas y crea el código.',
        'Díctale el código a tu vendedor: sirve para una sola venta y vence en 10 minutos.',
      ],
    },
    {
      id: 'productos',
      title: 'Agregar productos',
      plan: 'Todos los planes',
      steps: [
        'Entra a Inventario y toca "Nuevo". Si también ofreces servicios, el formulario te deja elegir entre producto y servicio.',
        'Escribe el nombre, el precio de venta y el costo unitario: con el costo, Qadre calcula tu ganancia.',
        'Elige la categoría o crea una con "Nueva categoría". Si quieres más orden, agrégale subcategorías.',
        'Indica las existencias y el stock mínimo. Cuando un producto llegue a ese número, Qadre te avisa que toca reabastecer.',
        'Agrega una foto para reconocerlo rápido al vender y para mostrarlo en tu catálogo.',
        'Guarda. El producto ya aparece en Ventas, listo para vender. En el menú de acciones de cada producto puedes ponerlo en promoción, desactivarlo o editarlo.',
      ],
    },
    {
      id: 'reabastecer',
      title: 'Reabastecer mercancía',
      plan: 'Todos los planes · Gerente y Supervisor',
      steps: [
        'Entra a Inventario › Reabastecer. Primero verás los productos por reabastecer; también puedes ver solo los agotados o todos.',
        'Escribe en cada producto cuánto llegó, o toca "Usar sugeridos" para llenar las cantidades recomendadas. Qadre te muestra en cuánto quedará cada uno.',
        'Toca "Revisar". Si quieres, agrega el proveedor, el número de factura y el costo de cada producto. Si cambias un costo, será el nuevo costo del producto.',
        'Toca "Registrar" y las existencias se suman solas.',
        'En "Entradas recientes" queda quién reabasteció, qué, cuándo y cuántas existencias había antes y después.',
      ],
    },
    {
      id: 'categorias',
      title: 'Categorías y subcategorías',
      plan: 'Todos los planes',
      steps: [
        'En Inventario toca el botón "Categorías y subcategorías", junto al buscador.',
        'Escribe el nombre de la categoría, por ejemplo Bebidas, y agrégala.',
        'Crea las subcategorías, por ejemplo Sin azúcar, y elige en qué categorías aparece cada una. Si no eliges ninguna, estará disponible en todas.',
        'Al crear o editar un producto, escoge su categoría y sus subcategorías.',
        'Usa los filtros "Categoría" y "Subcategoría" del inventario para encontrar productos rápido.',
      ],
    },
    {
      id: 'configuracion',
      title: 'Configurar tu negocio',
      plan: 'Todos los planes',
      steps: [
        'Entra a Ajustes › Negocio, sube tu logo, escribe el nombre y elige tu color de marca: se usan en tus tickets y tu catálogo.',
        'En "¿Qué vendes?" elige Productos, Servicios con cita, Ambos o DJ y eventos. Eso define los módulos que ves en el menú.',
        'En Ajustes › Contacto y pagos (en el celular, "Pagos") agrega tu WhatsApp, dirección, redes y cómo te pagan: cuenta, llave Bre-B, link de pago o el QR de tu banco.',
        'En Ajustes › Ticket elige el diseño y el mensaje de despedida, y mira cómo queda con una venta de ejemplo.',
        'Cuando cambias algo aparece la barra "Cambios sin guardar": toca "Guardar" para aplicarlo o "Descartar" para dejarlo como estaba.',
      ],
    },
    {
      id: 'ambos',
      title: 'Productos y citas a la vez',
      plan: 'Todos los planes · catálogo y reservas desde Pro',
      steps: [
        'Al crear tu cuenta elige "Ambos". Si ya la tienes, entra a Ajustes › Negocio, busca "¿Qué vendes?", elige "Ambos" y toca "Guardar".',
        'Tu menú queda con Agenda, Ventas e Inventario.',
        'En Inventario toca "Nuevo" y elige si agregas un producto, con sus existencias, o un servicio, con su duración.',
        'En Ajustes › Negocio, en "Agenda y reservas", define quién atiende y tu horario.',
        'Agenda y cobra tus citas en Agenda, y vende tus productos en Ventas.',
        'Si publicas tu catálogo, tus clientes ven productos y servicios en el mismo enlace.',
      ],
    },
    {
      id: 'eventos',
      title: 'Eventos: cotizar y cobrar',
      plan: 'Negocios de DJ, sonido y renta · todos los planes',
      steps: [
        'Al crear tu cuenta elige "DJ, sonido y renta para eventos". Si ya la tienes, entra a Ajustes › Negocio, elige "DJ y eventos" en "¿Qué vendes?" y toca "Guardar".',
        'En Eventos toca "Nuevo evento": escribe el nombre, el cliente, la fecha, el lugar y qué días salen y vuelven los equipos.',
        'Toca "Agregar equipo o paquete". Si no alcanzan para esas fechas, Qadre te avisa. Toca "Cotizar" para guardar la cotización.',
        'Abre el evento y toca "Enviar" para compartir la cotización en PDF o imagen, con tu logo y tus colores.',
        'Cuando el cliente acepte, toca "Confirmar": los equipos quedan apartados.',
        'Toca "Recibir pago" para registrar el anticipo y los abonos. Cada pago queda en Ventas › Historial con su ticket. Para recibir efectivo, la caja debe estar abierta.',
        'En la cuenta del evento toca "Gasto" para anotar transporte o personal: el Gerente ve la ganancia de cada evento.',
      ],
    },
    {
      id: 'equipos',
      title: 'Eventos: equipos y plantillas',
      plan: 'Negocios de DJ, sonido y renta · todos los planes',
      steps: [
        'En Eventos › Plantillas toca "Cargar plantillas" para empezar con productos, paquetes, checklist y recordatorios de ejemplo. Luego ponles precio y cantidad en Inventario.',
        'En "Paquetes y lo que llevan" define qué equipos incluye cada paquete. Al confirmar un evento se apartan solos.',
        'En Inventario toca "Etiquetas QR" para imprimir una por cada equipo. Ahí también ves qué está libre u ocupado en la fecha que elijas.',
        'El día del evento abre "Salida y retorno" y toca "Entregar" para leer las etiquetas con la cámara. También puedes marcar cada equipo a mano o tocar "Todo".',
        'Al regresar, cambia a Retorno y toca "Recibir". Si algo se dañó o falta, escríbelo en la nota de esa pieza. En Eventos › Entregas queda quién movió cada equipo y cuándo.',
        'En "Recordatorios" del evento toca el ícono de WhatsApp para enviarle al cliente el mensaje con su fecha y saldo ya escritos.',
        'Cuando todo haya vuelto, toca "Terminar".',
      ],
    },
    {
      id: 'fiados',
      title: 'Fiados y abonos',
      plan: 'Desde el plan Pro',
      steps: [
        'En Ventas agrega los productos, toca "Cobrar" y elige "Crédito".',
        'Escoge el cliente o escribe su nombre y WhatsApp. La venta queda en Ventas › Por cobrar.',
        'Cuando el cliente pague, abre su cuenta en Por cobrar y toca "Registrar abono".',
        'Envíale el comprobante con el saldo nuevo usando "Compartir comprobante".',
        'Para cobrar a tiempo, usa "Recordar por WhatsApp" o envía el estado de cuenta en PDF o imagen.',
      ],
    },
    {
      id: 'catalogo',
      title: 'Catálogo digital',
      plan: 'Desde el plan Pro',
      steps: [
        'Entra a Ajustes › Contacto y pagos (en el celular, "Pagos") y agrega tu WhatsApp y tus medios de pago.',
        'En Ajustes › Catálogo abre "Publicar y compartir", activa "Publicar catálogo" y, si quieres que te encuentren en buscadores, "Aparecer en Google".',
        'Personalízalo en "Estilo y colores", "Portada" y "Textos", y ordena novedades, promociones, productos y servicios en "Orden de secciones". Toca "Guardar".',
        'Ve a Marketing › Catálogo para copiar tu enlace, enviarlo por WhatsApp o descargar el código QR.',
        'Tus clientes eligen productos, arman el carrito y hacen el pedido. Te llega a Ventas › Pedidos y pueden seguir la conversación por WhatsApp.',
      ],
    },
    {
      id: 'pedidos',
      title: 'Pedidos del catálogo',
      plan: 'Desde el plan Pro',
      steps: [
        'Cuando un cliente pide en tu catálogo, el pedido aparece solo en Ventas › Pedidos con su código, sus datos y el total.',
        'Toca "Confirmar". Si faltan unidades, Qadre te avisa. Después se abre WhatsApp con el mensaje para el cliente ya escrito.',
        'Cuando lo tengas preparado toca "Listo", y al despacharlo o entregarlo, "Entregar".',
        'Cuando el cliente pague, abre el pedido y toca "Cobrar" para registrar la venta.',
        'Tu cliente ve en qué va su pedido desde su propio enlace, sin crear una cuenta.',
      ],
    },
    {
      id: 'vitrina',
      title: 'Catálogo atractivo y en Google',
      plan: 'Desde el plan Pro',
      steps: [
        'En Ajustes › Catálogo › Portada sube hasta 3 fotos. Con dos o tres, la portada pasa de una a otra como en una película.',
        'Ahí mismo, en "Fechas especiales", elige la decoración: Navidad, Año Nuevo, Día de la Madre y más, sin cambiar tus colores.',
        'En "Textos" escribe la "Presentación": qué vendes, para quién y qué te hace diferente.',
        'En "Publicar y compartir", busca "Cómo te encuentran en Google", escribe tu rubro y revisa qué datos te faltan.',
        'En Ajustes › Contacto y pagos toca "Marca tu negocio en el mapa" para que tus clientes vean dónde estás, con tu logo.',
        'Al compartir tu enlace por WhatsApp sale una tarjeta con tu logo y el nombre de tu negocio.',
      ],
    },
    {
      id: 'posters',
      title: 'Pósters de marketing',
      plan: 'Todos los planes (según el cupo del plan)',
      steps: [
        'Entra a Marketing › Crear póster.',
        'Elige el producto y el formato: post cuadrado, historia o volante.',
        'Escoge una plantilla y ajusta colores y textos; la foto y el precio salen de tu inventario. El asistente de diseño te ayuda con ideas y contraste.',
        'Toca "Compartir por WhatsApp" para enviarlo o "Descargar PNG" para guardarlo.',
        'Con "Por lote" creas pósters de varios productos a la vez.',
      ],
    },
    {
      id: 'resultados',
      title: 'Novedades y resultados',
      plan: 'Desde el plan Pro',
      steps: [
        'En Marketing › Publicaciones toca el botón + y sube una foto o video que ya tengas.',
        'Únelo a un producto o servicio. Aparece en tu catálogo, en "Novedades".',
        'En Marketing › Resultados mira cuántas personas visitaron tu catálogo, agregaron al carrito y te escribieron por WhatsApp.',
        'Revisa "Lo que más mueve tu catálogo" para saber qué productos compartir más.',
      ],
    },
    {
      id: 'citas',
      title: 'Agenda de citas',
      plan: 'Negocios de servicios · reservas en línea desde Pro',
      steps: [
        'En Inventario toca "Nuevo", elige servicio y escribe el nombre, la duración y el precio. También puedes crear paquetes de varias sesiones o pedir un anticipo.',
        'En Ajustes › Negocio, en "Agenda y reservas", define quién atiende y tu horario. Activa "Recibir reservas desde el catálogo" si quieres reservas en línea.',
        'En Agenda toca "Nueva cita" o un espacio libre: elige el servicio, el cliente, la hora y quién atiende. Qadre te avisa si la hora se cruza con otra cita.',
        'Para reprogramar, arrastra la cita a otra hora en la vista de día o semana.',
        'Envíale el recordatorio al cliente por WhatsApp desde la agenda y, al terminar, cobra la cita ahí mismo.',
      ],
    },
    {
      id: 'equipo',
      title: 'Equipo y asistencia',
      plan: 'Usuarios desde Pro · asistencia en Negocio Total',
      steps: [
        'En Equipo › Perfiles toca "Nuevo perfil" y elige el perfil: Gerente, Supervisor o Colaborador.',
        'En Equipo › Turnos programa la semana de cada persona, con sus descansos y almuerzos.',
        'Cada colaborador marca en Equipo "Iniciar turno", "Descanso", "Almuerzo" y "Terminar turno".',
        'En Novedades se piden y aprueban salidas tempranas, horas extra y ausencias.',
        'En Asistencia ves días y horas trabajadas, recargos, llegadas tarde y ausencias.',
      ],
    },
  ];

  readonly activeGuide = signal<string>('vender');

  currentGuide(): Guide {
    return this.guides.find((g) => g.id === this.activeGuide()) ?? this.guides[0];
  }

  // Solo se embeben ids de YouTube escritos aquí, nunca datos de usuarios
  videoUrl(id: string): SafeResourceUrl {
    return this.sanitizer.bypassSecurityTrustResourceUrl(`https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}`);
  }

  isBool(v: boolean | string): v is boolean {
    return typeof v === 'boolean';
  }

  readonly faqs: FaqItem[] = [
    {
      id: 0,
      question: '¿Necesito instalar algún programa?',
      answer:
        'No. Qadre funciona en la nube desde el navegador de tu celular, tablet o computador. Si usas Android, también puedes instalar Qadre pos para imprimir tickets en impresora térmica.',
    },
    {
      id: 1,
      question: '¿Cómo funciona la prueba gratuita de 15 días?',
      answer:
        'Te registras gratis y revisamos tu tienda. Cuando la aprobamos, tienes 15 días de Negocio Total con todo incluido, sin tarjeta de crédito. Al terminar sigues en Emprendedor sin perder tus datos, o eliges un plan pago.',
    },
    {
      id: 2,
      question: '¿Puedo imprimir tickets en mi mostrador?',
      answer:
        'Sí. Desde Qadre pos, la app de Android, puedes imprimir en impresoras térmicas Bluetooth y abrir el cajón monedero. En cualquier dispositivo puedes compartir el ticket como imagen o PDF por WhatsApp.',
    },
    {
      id: 3,
      question: '¿Cómo funciona el catálogo digital con pedidos por WhatsApp?',
      answer:
        'Desde el plan Pro, Qadre crea un enlace y un código QR para tu tienda (app.qadre.net/c/tu-tienda). Tus clientes eligen productos, arman el carrito y hacen el pedido: te llega a Ventas › Pedidos, donde lo confirmas, lo preparas y lo cobras, y le avisas por WhatsApp con el mensaje ya escrito. El cliente ve el estado de su pedido en un enlace. Puedes personalizar su estilo y permitir que aparezca en Google.',
    },
    {
      id: 4,
      question: '¿Qué son los fiados y comprobantes de abono?',
      answer:
        'Desde el plan Pro llevas el control de quién te debe. Cuando un cliente abona, Qadre genera un comprobante en imagen con el saldo anterior y el nuevo para enviárselo por WhatsApp.',
    },
    {
      id: 5,
      question: '¿Cómo pago mi plan?',
      answer:
        'Por ahora activamos tu plan cuando nos confirmas el pago por WhatsApp o correo. Si un plan pago vence, tu negocio pasa a Emprendedor sin perder datos.',
    },
    {
      id: 6,
      question: '¿Puedo vender al detal y por mayor?',
      answer:
        'Sí. Al cobrar eliges Detal o Mayorista y ajustas el precio de cada producto para esa venta. Tú defines el tope de descuento de tu equipo y, si hace falta más, autorizas una sola venta con un código que vence en 10 minutos.',
    },
  ];

  toggleBilling(cycle: 'monthly' | 'annual') {
    this.billingCycle.set(cycle);
  }

  toggleFaq(id: number) {
    this.activeFaq.update((curr) => (curr === id ? null : id));
  }

  toggleMobileMenu() {
    this.mobileMenuOpen.update((v) => !v);
  }

  openPrivacyModal(e?: Event) {
    if (e) e.preventDefault();
    this.privacyModalOpen.set(true);
  }

  closePrivacyModal() {
    this.privacyModalOpen.set(false);
  }

  closeMobileMenu() {
    this.mobileMenuOpen.set(false);
  }

  getPrice(plan: PlanItem): number {
    if (this.billingCycle() === 'annual') {
      // 20% discount on annual
      return Math.round(plan.priceMonthly * 0.8);
    }
    return plan.priceMonthly;
  }

  formatMoney(amount: number): string {
    return new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 }).format(amount);
  }

  /** Envía la solicitud a la API, que la reenvía por correo al equipo comercial. */
  async sendContact() {
    const d = this.contactData;
    if (!d.name.trim() || !d.phone.trim() || this.contactStatus() === 'sending') return;
    if (!d.terms) {
      this.contactError.set('Debes autorizar el tratamiento de tus datos personales conforme a la ley para poder enviarte la información.');
      this.contactStatus.set('error');
      return;
    }
    this.contactStatus.set('sending');
    // La API de contacto publicada aún no acepta estos tipos: van como productos y se aclara en el mensaje
    const note = CONTACT_TYPE_NOTES[d.type];
    try {
      const res = await fetch(`${API_URL}/public/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: d.name.trim(),
          business: d.business.trim() || undefined,
          type: note ? 'productos' : d.type,
          phone: d.phone.trim(),
          email: d.email.trim() || undefined,
          message: [note, d.message.trim()].filter(Boolean).join('\n') || undefined,
          website: d.website || undefined,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        const msg = Array.isArray(body?.message) ? body.message[0] : body?.message;
        throw new Error(msg || 'No pudimos enviar tu solicitud.');
      }
      this.contactStatus.set('sent');
    } catch (e) {
      this.contactError.set(e instanceof Error && e.message !== 'Failed to fetch' ? e.message : 'No pudimos enviar tu solicitud. Revisa tu conexión e inténtalo de nuevo.');
      this.contactStatus.set('error');
    }
  }
}
