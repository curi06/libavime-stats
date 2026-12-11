import type { Metadata } from "next";
import PaginaLegal, { CORREO_CONTACTO, RESPONSABLE } from "@/app/components/plataforma/PaginaLegal";

export const metadata: Metadata = {
  title: "Política de privacidad · 5Pro Sport",
  description: "Qué datos guarda 5Pro Sport, para qué y cómo pedir que se corrijan o borren.",
};

export default function PrivacidadPage() {
  return (
    <PaginaLegal titulo="Política de privacidad" actualizado="10 de diciembre de 2026">
      <p>
        Esta política explica qué datos personales guarda 5Pro Sport (antes Quinteto Pro), para qué se usan y qué derechos tienes,
        conforme a la Ley 172-13 de la República Dominicana sobre protección de datos personales. La responsable
        es <strong>{RESPONSABLE}</strong> (<a href={`mailto:${CORREO_CONTACTO}`} className="font-bold underline">{CORREO_CONTACTO}</a>).
      </p>

      <h2>1. Qué datos guardamos</h2>
      <ul>
        <li>
          <strong>De quienes administran o anotan</strong>: nombre, correo electrónico, contraseña (guardada cifrada;
          nadie puede verla) y el rol en la liga.
        </li>
        <li>
          <strong>De quienes solicitan una liga</strong>: nombre de la liga, ciudad, nombre, correo, teléfono y el
          mensaje que envían.
        </li>
        <li>
          <strong>De los jugadores</strong>, que sube cada liga: nombre, número, posición, equipo, foto y estadísticas
          de los partidos. Estos datos son <strong>públicos</strong> en la página de la liga.
        </li>
        <li>
          <strong>Datos técnicos</strong>: los necesarios para mantener la sesión iniciada. No usamos cookies de
          publicidad ni rastreadores de terceros.
        </li>
      </ul>

      <h2>2. Para qué los usamos</h2>
      <ul>
        <li>Mostrar el calendario, los resultados y las estadísticas de cada liga.</li>
        <li>Permitir que cada liga administre su información y anote partidos.</li>
        <li>Enviar invitaciones y avisos del servicio por correo.</li>
        <li>No vendemos ni alquilamos datos personales, ni los usamos para publicidad.</li>
      </ul>

      <h2>3. Quién es responsable de los datos de los jugadores</h2>
      <p>
        Cada liga decide qué publica de sus jugadores y debe tener su permiso (o el de su madre, padre o tutor si
        es menor de edad). 5Pro Sport guarda y muestra esa información por encargo de la liga.
      </p>

      <h2>4. Dónde se guardan</h2>
      <p>
        Los datos se guardan con proveedores de alojamiento en la nube (Supabase para la base de datos y las fotos,
        y Vercel para el sitio), cuyos servidores pueden estar fuera de la República Dominicana. Estos proveedores
        aplican medidas de seguridad como cifrado y control de acceso. Cada liga solo puede modificar su propia
        información.
      </p>

      <h2>5. Cuánto tiempo</h2>
      <p>
        Mientras la liga use la plataforma. Si una liga pide salir, sus datos se borran en un plazo máximo de 30
        días, salvo lo que la ley obligue a conservar.
      </p>

      <h2>6. Tus derechos</h2>
      <p>
        Puedes pedir ver, corregir o borrar tus datos, o que dejen de publicarse. Si eres jugador, puedes pedirlo a
        tu liga o directamente a{" "}
        <a href={`mailto:${CORREO_CONTACTO}`} className="font-bold underline">{CORREO_CONTACTO}</a>. Respondemos en un
        plazo máximo de 10 días hábiles.
      </p>

      <h2>7. Cambios</h2>
      <p>Si esta política cambia de forma importante, se avisará a los administradores de cada liga.</p>
    </PaginaLegal>
  );
}
