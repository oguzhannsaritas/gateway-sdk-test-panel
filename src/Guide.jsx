import { config } from './gateway.js';

const STEPS = [
    {
        title: 'Gateway paneline girin ve profilinizi açın',
        image: '/guide/profile-menu.png',
        narrow: true,
        body: (
            <>
                <a href="https://gateway.connexease.com" target="_blank" rel="noreferrer">gateway.connexease.com</a>'a
                giriş yapın. Sağ üstteki profil menüsünü açıp <b>My Profile</b>'a tıklayın.
            </>
        ),
    },
    {
        title: 'Publishable key',
        image: '/guide/publishable-key.png',
        body: (
            <>
                <b>Organization</b> sekmesine geçin. <b>Publishable Key</b> bölümündeki <code>pb_…</code> değerini
                kopyalayıp Test sekmesindeki <b>Publishable key</b> alanına yapıştırın. Bu anahtar tarayıcıda
                kullanılmak içindir; bir organizasyonun tek publishable key'i olur.
            </>
        ),
    },
    {
        title: 'Secret key',
        image: '/guide/secret-key.png',
        body: (
            <>
                Aynı sayfada <b>Secret Keys</b> bölümünden <b>Create Secret Key</b> ile yeni bir anahtar oluşturun.
                Tam değer yalnız oluşturulduğu anda, bir kez gösterilir; hemen güvenli bir yere kaydedin. Mevcut
                anahtarların yalnız son dört karakteri görünür. Secret key yalnız sizin backend'inizde durur; bu test
                panelinde de yalnız bu bilgisayardaki test sunucusuna gider, tarayıcıda saklanmaz.
            </>
        ),
    },
    {
        title: 'Allowed Origins',
        image: '/guide/allowed-origins.png',
        body: (
            <>
                Aynı sayfanın altındaki <b>Allowed Origins</b> alanına SDK'yı çalıştıracağınız sitenin adresini yazıp
                Enter'a basın. Bu test paneli için: <code>{config.origin}</code> (sayfayı açtığınız adres; ngrok gibi
                bir tünelden açtıysanız tünelin <code>https</code> adresi, localhost'tan da açacaksanız ikisini de
                ekleyin). Adres şema, alan adı ve portuyla
                birebir aynı olmalı, sonunda yol olmadan (<code>https://www.siteniz.com</code> gibi). Listede olmayan
                bir siteden gelen istekleri Gateway <code>403</code> ile reddeder. Panelin notuna göre yeni eklenen
                adresin Meta tarafından onaylanması 48 saati bulabilir.
            </>
        ),
    },
    {
        title: 'App ID',
        image: '/guide/app-id.png',
        body: (
            <>
                Soldaki menüden <b>All Apps</b>'e girip WhatsApp uygulamanızı açın. <b>Account</b> sekmesindeki{' '}
                <b>App ID</b> (<code>app_…</code>) değerini kopyalayıp Test sekmesindeki <b>App ID</b> alanına
                yapıştırın. Uygulama sayfasının adres çubuğunda da görünür: <code>…/app/app_…</code>.
            </>
        ),
    },
    {
        title: 'Template ID (düzenleme için, isteğe bağlı)',
        images: ['/guide/template-list.png', '/guide/template-id.png'],
        body: (
            <>
                Bir şablonu düzenlemeyi denemek için onun Meta'daki ID'si gerekir. Uygulamanızın <b>Templates</b>{' '}
                sekmesinde şablonun satırına tıklayın. Açılan <b>Template Details</b> sayfasındaki <b>Template ID</b>{' '}
                değerini kopyalayıp Test sekmesindeki <b>Template'in Meta ID'si</b> alanına yapıştırın, ardından{' '}
                <b>Template düzenle</b>'ye basın. ID adres çubuğunda da görünür: <code>…/template/&lt;ID&gt;</code>.
                Panelin notuna göre onaylı bir şablon 30 günde en fazla 10 kez, 24 saatte bir kez düzenlenebilir.
            </>
        ),
    },
];

/** The Embedded Signup SDK needs only the first four steps: no App ID, no template. */
const SIGNUP_STEPS = 4;

export function Guide({ onDone, sdk = 'panel' }) {
    const signup = sdk === 'signup';
    const steps = signup ? STEPS.slice(0, SIGNUP_STEPS) : STEPS;
    return (
        <div className="guide">
            <p className="lead">
                {signup ? (
                    <>
                        Embedded Signup SDK'yı denemek için Gateway panelinden iki değer ve bir ayar gerekiyor: publishable
                        key, secret key ve Allowed Origins. App ID gerekmez; akış tamamlanınca bağlanan uygulamanın App ID'si{' '}
                        <code>onSuccess</code> ile gelir.
                    </>
                ) : (
                    <>
                        Test panelini çalıştırmak için Gateway panelinden üç değer ve bir ayar gerekiyor: publishable key,
                        secret key, App ID ve Allowed Origins. Template düzenlemeyi denemek için bir de şablonun Template
                        ID'si.
                    </>
                )}
            </p>
            {steps.map((step, index) => (
                <section key={step.title} className="step">
                    <h3>
                        <span className="num">{index + 1}</span>
                        {step.title}
                    </h3>
                    <p>{step.body}</p>
                    {(step.images ?? [step.image]).map((src) => (
                        <img key={src} src={src} alt={step.title} loading="lazy" className={step.narrow ? 'narrow' : undefined} />
                    ))}
                </section>
            ))}
            <section className="step">
                <h3>
                    <span className="num">{steps.length + 1}</span>
                    Test edin
                </h3>
                {signup ? (
                    <p>
                        İki değeri Test sekmesinin en üstündeki alanlara girip <b>Bağlan</b>'a, ardından <b>WhatsApp'ı bağla</b>'ya
                        basın. Akışı Meta'nın penceresinde sonuna kadar tamamlarsanız numara organizasyonunuza gerçekten
                        bağlanır; sonuç <b>Olaylar</b>'da ve <b>Son sonuç</b>'ta görünür.
                    </p>
                ) : (
                    <p>
                        Üç değeri Test sekmesinin en üstündeki alanlara girip <b>Bağlan</b>'a basın. Insight ve template
                        popup'ları sizin verinizle açılır; her bölümün altında aynı sonucu veren kod durur. Düzenleme için
                        Template ID'yi <b>Popup'lar</b> bölümündeki alana girin.
                    </p>
                )}
                <button className="primary" type="button" onClick={onDone}>Test sekmesine geç</button>
            </section>
        </div>
    );
}
