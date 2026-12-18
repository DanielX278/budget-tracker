package com.budgettracker.companion

import java.util.concurrent.ConcurrentHashMap

/**
 * Smart local pre-filter for Google Wallet and banking notifications.
 * Rejects OTP codes, security prompts, marketing promos, and repeated updates,
 * while passing real expense/income/refund alerts cleanly to Drive `inbox/`.
 */
object NotificationFilter {

    const val GOOGLE_WALLET_PACKAGE = "com.google.android.apps.walletnfcrel"
    const val GOOGLE_PAY_PACKAGE = "com.google.android.apps.nbu.paisa.user"

    val DEFAULT_ENABLED_PACKAGES: Set<String> = setOf(
        GOOGLE_WALLET_PACKAGE,
        GOOGLE_PAY_PACKAGE,
        "com.revolut.revolut",
        "com.transferwise.android",
        "com.paypal.android.p2pmobile",
    )

    /**
     * Common payment, wallet, and banking packages sorted to the top in Settings.
     */
    val KNOWN_FINANCE_PACKAGES: Set<String> = setOf(
        GOOGLE_WALLET_PACKAGE,
        GOOGLE_PAY_PACKAGE,
        "com.revolut.revolut",
        "com.transferwise.android",
        "com.paypal.android.p2pmobile",
        "de.number26.android",
        "co.uk.getmondo",
        "com.starlingbank.android",
        "com.ubs.swidK2Y.android",
        "com.ubs.mobilebanking",
        "ch.postfinance.android",
        "ch.raiffeisen.ebanking",
        "ch.zkb.mobilebanking",
        "ch.neonbanking.app",
        "com.yuh.app",
        "ch.twint.payment",
        "ch.ubs.twint",
        "ch.postfinance.twint",
        "com.latuabancaperandroid", // Intesa Sanpaolo
        "com.unicredit",
        "it.fineco.mobile",
        "com.satispay.customer",
        "com.imaginecurve.curve.prd",
        "com.bunq.android",
        "com.myklarnamobile",
        "com.americanexpress.android.acctsvcs.us",
        "com.chase.sig.android",
        "com.ing.mobile",
        "com.bbva.bbvacontigo",
        "com.santander.app",
        "com.monzo.android",
    )

    private val FINANCE_NAME_HINT = Regex(
        """\b(wallet|pay|bank|banca|banque|revolut|wise|paypal|twint|ubs|postfinance|raiffeisen|neon|yuh|n26|monzo|intesa|unicredit|fineco|satispay|curve|bunq|amex|visa|mastercard|card|credit|finance)\b""",
        RegexOption.IGNORE_CASE,
    )

    private val OTP_OR_SECURITY_NOISE = Regex(
        """\b(otp|one[\s-]?time|verification\s+code|security\s+code|passcode|codice\s+di\s+sicurezza|codice\s+di\s+verifica|best[äa]tigungscode|code\s+de\s+v[ée]rification|approve\s+login|confirm\s+sign[\s-]?in|new\s+device\s+login|2fa|pin\s+code)\b""",
        RegexOption.IGNORE_CASE,
    )

    private val PROMO_NOISE = Regex(
        """\b(earn\s+up\s+to|cashback\s+offer|invite\s+a\s+friend|refer\s+a\s+friend|limited[\s-]+time\s+offer|promo\s+code|upgrade\s+to\s+metal|upgrade\s+your\s+plan|discover\s+our|try\s+for\s+free)\b""",
        RegexOption.IGNORE_CASE,
    )

    private val CURRENCY_AND_AMOUNT = Regex(
        """(?:(?:CHF|EUR|USD|GBP|JPY|CAD|AUD|PLN|CZK|SEK|NOK|DKK|S?Fr\.?|US\$|[€$£¥₹₩₺₪]|zł|Kč)\s*[-+]?\s*\d{1,3}(?:[.,'\s]\d{3})*(?:[.,]\d{1,2})?|[-+]?\s*\d{1,3}(?:[.,'\s]\d{3})*(?:[.,]\d{1,2})?\s*(?:CHF|EUR|USD|GBP|JPY|CAD|AUD|PLN|CZK|SEK|NOK|DKK|S?Fr\.?|US\$|[€$£¥₹₩₺₪]|zł|Kč))""",
        RegexOption.IGNORE_CASE,
    )

    private val PAYMENT_VERB = Regex(
        """\b(paid|spent|charged|purchase|payment|transaction|debited|credited|received|refund|refunded|sent|transfer|withdrawal|top[\s-]?up|pagato|speso|addebito|pagamento|acquisto|accredito|ricevuto|rimborso|bonifico|bezahlt|ausgegeben|zahlung|abbuchung|gutschrift|erstattung|pay[ée]|paiement|d[ée]bit|cr[ée]dit|remboursement|virement|tap\s+to\s+pay)\b""",
        RegexOption.IGNORE_CASE,
    )

    private val ANY_NUMBER = Regex("""\d+(?:[.,]\d{1,2})?""")

    private const val DEDUPE_WINDOW_MS = 120_000L
    private val recentHashes = ConcurrentHashMap<String, Long>()

    fun isLikelyFinanceApp(packageName: String, appLabel: String): Boolean {
        if (packageName in KNOWN_FINANCE_PACKAGES) return true
        return FINANCE_NAME_HINT.containsMatchIn(appLabel) || FINANCE_NAME_HINT.containsMatchIn(packageName)
    }

    fun shouldCapture(
        packageName: String,
        title: String,
        body: String,
        bigText: String,
        nowMs: Long = System.currentTimeMillis(),
    ): Boolean {
        val combined = listOf(title, body, bigText)
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .distinct()
            .joinToString(" — ")

        if (combined.length < 3) return false
        if (OTP_OR_SECURITY_NOISE.containsMatchIn(combined)) return false
        if (PROMO_NOISE.containsMatchIn(combined)) return false

        val hasCurrencyAmount = CURRENCY_AND_AMOUNT.containsMatchIn(combined)
        val hasVerbAndAmount = PAYMENT_VERB.containsMatchIn(combined) && ANY_NUMBER.containsMatchIn(combined)
        if (!hasCurrencyAmount && !hasVerbAndAmount) return false

        // Rolling 2-minute dedupe against Android re-posting/updating the same alert
        val key = "$packageName|${combined.lowercase().replace(Regex("\\s+"), " ")}"
        pruneOld(nowMs)
        val prev = recentHashes.put(key, nowMs)
        if (prev != null && (nowMs - prev) < DEDUPE_WINDOW_MS) {
            return false
        }
        return true
    }

    private fun pruneOld(nowMs: Long) {
        if (recentHashes.size < 40) return
        val iter = recentHashes.entries.iterator()
        while (iter.hasNext()) {
            val e = iter.next()
            if (nowMs - e.value > DEDUPE_WINDOW_MS) iter.remove()
        }
    }
}
