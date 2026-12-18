const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json"
};

function respond(status, body) {
    return new Response(JSON.stringify(body), { status, headers });
}

export async function handleConfirmation(request, admin) {
    try {
        return await processConfirmation(request, admin);
    } catch (error) {
        console.error("Oväntat fel vid e-postbekräftelse", error);
        return respond(500, { error: "E-postadressen kunde inte bekräftas." });
    }
}

async function processConfirmation(request, admin) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method !== "POST") return respond(405, { error: "Metoden stöds inte." });

    const authorization = request.headers.get("Authorization") || "";
    const match = authorization.match(/^Bearer (\S+)$/i);
    if (!match) return respond(401, { error: "Inloggning krävs." });
    const { data: session, error: sessionError } = await admin.auth.getUser(match[1]);
    if (sessionError || !session?.user?.id) return respond(401, { error: "Inloggningen är inte giltig." });

    let body;
    try {
        body = await request.json();
    } catch {
        return respond(400, { error: "Ogiltig begäran." });
    }
    if (typeof body?.userId !== "string"
        || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.userId)
        || typeof body.email !== "string" || !body.email.trim()) {
        return respond(400, { error: "Användare och e-postadress måste anges." });
    }

    const { data: actor, error: actorError } = await admin.from("profiles")
        .select("id, role, kar_id").eq("id", session.user.id).maybeSingle();
    if (actorError) {
        console.error("Kunde inte kontrollera administratör", actorError);
        return respond(500, { error: "Kunde inte kontrollera administratörens behörighet." });
    }
    if (!actor || actor.role !== "admin") return respond(403, { error: "Endast administratörer får bekräfta e-post." });

    const { data: target, error: targetError } = await admin.from("profiles")
        .select("id, role, kar_id, requested_kar_id").eq("id", body.userId).maybeSingle();
    if (targetError) {
        console.error("Kunde inte kontrollera användaren", targetError);
        return respond(500, { error: "Kunde inte kontrollera användaren." });
    }
    if (!target) return respond(404, { error: "Användaren finns inte." });
    const systemAdmin = !actor.kar_id;
    const allowed = systemAdmin || (actor.kar_id && (
        target.kar_id === actor.kar_id
        || (!target.kar_id && target.role !== "admin" && target.requested_kar_id === actor.kar_id)
    ));
    if (!allowed) return respond(403, { error: "Du får bara bekräfta användare i din kår eller som ansökt till den." });

    const { data: account, error: accountError } = await admin.auth.admin.getUserById(body.userId);
    if (accountError || !account?.user) {
        console.error("Kunde inte hämta inloggningskontot", accountError);
        return respond(500, { error: "Kunde inte hämta inloggningskontot." });
    }
    if (!account.user.email || account.user.email.toLowerCase() !== body.email.trim().toLowerCase()) {
        return respond(409, { error: "E-postadressen har ändrats. Uppdatera listan och kontrollera adressen igen." });
    }
    if (account.user.email_confirmed_at) return respond(200, { confirmed: true, alreadyConfirmed: true });

    const { error: updateError } = await admin.auth.admin.updateUserById(body.userId, { email_confirm: true });
    if (updateError) {
        console.error("Kunde inte bekräfta e-post", updateError);
        return respond(500, { error: "E-postadressen kunde inte bekräftas." });
    }
    console.info("E-post bekräftad av administratör", { actorId: actor.id, userId: target.id });
    return respond(200, { confirmed: true, alreadyConfirmed: false });
}
