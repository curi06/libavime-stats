import type { Metadata } from "next";
import Link from "next/link";
import PaginaLegal, { CORREO_CONTACTO, RESPONSABLE } from "@/app/components/plataforma/PaginaLegal";

export const metadata: Metadata = {
  title: "Términos de uso · 5Pro Sport",
  description: "Condiciones para usar 5Pro Sport, la plataforma de estadísticas para ligas de baloncesto.",
};

export default function TerminosPage() {
  return (
    <PaginaLegal titulo="Términos de uso" actualizado="10 de diciembre de 2026">
      <p>
        5Pro Sport (antes Quinteto Pro) es una plataforma para que ligas de baloncesto publiquen calendario, resultados y
        estadísticas, anoten sus partidos en vivo y creen diseños para redes sociales. La administra{" "}
        <strong>{RESPONSABLE}</strong>, en la República Dominicana. Al usar la plataforma aceptas estos términos.
      </p>

      <h2>1. Cuentas y ligas</h2>
      <ul>
        <li>Las ligas se crean por solicitud y 5Pro Sport decide si las aprueba.</li>
        <li>
          Cada liga tiene administradores que invitan a su equipo (planilla, consulta). Cada persona cuida su
          contraseña y es responsable de lo que se haga con su cuenta.
        </li>
        <li>Debes tener al menos 18 años para administrar una liga o anotar partidos.</li>
      </ul>

      <h2>2. Lo que publica cada liga</h2>
      <ul>
        <li>
          Cada liga es responsable de la información que sube: nombres, números, fotos y estadísticas de sus
          jugadores, logos de equipos y diseños.
        </li>
        <li>
          La liga debe contar con el permiso de sus jugadores para publicar su nombre, foto y estadísticas. Si un
          jugador es menor de edad, el permiso debe darlo su madre, padre o tutor.
        </li>
        <li>
          No se permite publicar contenido ofensivo, discriminatorio, que infrinja derechos de autor o marcas
          ajenas, ni datos sensibles (por ejemplo, de salud) de los jugadores.
        </li>
        <li>
          La liga conserva sus derechos sobre su contenido y permite a 5Pro Sport mostrarlo en su página
          pública y en las imágenes que se comparten en redes.
        </li>
      </ul>

      <h2>3. Uso correcto</h2>
      <ul>
        <li>No intentes entrar a ligas o cuentas que no son tuyas ni afectar el funcionamiento del sitio.</li>
        <li>No uses la plataforma para enviar publicidad no deseada ni para fines ilegales.</li>
        <li>Podemos suspender una liga o una cuenta que incumpla estos términos, avisando cuando sea posible.</li>
      </ul>

      <h2>4. Precio</h2>
      <p>
        Durante el lanzamiento el servicio es <strong>gratuito</strong>. Si en el futuro se cobra, se avisará a
        cada liga con al menos 30 días de anticipación y podrá decidir si continúa.
      </p>

      <h2>5. Disponibilidad y responsabilidad</h2>
      <ul>
        <li>
          Trabajamos para que la plataforma funcione siempre, pero puede haber interrupciones por mantenimiento o
          fallas de los proveedores. La planilla guarda las jugadas en el dispositivo si se pierde la conexión.
        </li>
        <li>
          Las estadísticas son las que anota cada liga; 5Pro Sport no garantiza que sean exactas ni es
          responsable por decisiones tomadas a partir de ellas.
        </li>
        <li>
          Recomendamos que cada liga descargue periódicamente sus reportes (PDF de estadísticas) como respaldo.
        </li>
      </ul>

      <h2>6. Salir de la plataforma</h2>
      <p>
        Una liga puede pedir en cualquier momento que se borren sus datos escribiendo a{" "}
        <a href={`mailto:${CORREO_CONTACTO}`} className="font-bold underline">{CORREO_CONTACTO}</a>. Se hará en un
        plazo máximo de 30 días. Ver también la <Link href="/privacidad" className="font-bold underline">Política de privacidad</Link>.
      </p>

      <h2>7. Cambios</h2>
      <p>
        Estos términos pueden cambiar. Si el cambio es importante, se avisará a los administradores de cada liga.
        Se rigen por las leyes de la República Dominicana.
      </p>

      <h2>8. Contacto</h2>
      <p>
        {RESPONSABLE} · <a href={`mailto:${CORREO_CONTACTO}`} className="font-bold underline">{CORREO_CONTACTO}</a>
      </p>
    </PaginaLegal>
  );
}
