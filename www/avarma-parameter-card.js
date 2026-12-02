/**
 * Avarma Parameter-Tabelle Custom Lovelace Card für Home Assistant
 * Zeigt alle Parameter P00-P136 mit Doku-Erklärung, Suche, Kategorie-Filter
 * und integriertem Schreibschutz-Schalter (5-Minuten-Auto-Lock).
 *
 * Installation:
 * 1. Diese Datei nach /homeassistant/www/avarma-parameter-card.js kopieren.
 * 2. In Home Assistant: Einstellungen -> Dashboards -> (⋮) -> Ressourcen -> Hinzufügen:
 *      URL: /local/avarma-parameter-card.js
 *      Typ: JavaScript-Modul
 * 3. Auf einem eigenen Tab (Ansichtstyp: Panel (1 Karte)) hinzufügen:
 *      type: custom:avarma-parameter-card
 *      prefix: avarma
 */

const AVARMA_P_PARAMS = [{"id": "p00", "code": "P00", "addr": 8192, "cat": "Basis", "title": "Funktionsauswahl 1 (Ein/Aus)", "desc": "0: Aus, 1: Ein", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p01", "code": "P01", "addr": 8193, "cat": "Basis", "title": "Funktionsauswahl 2 (Betriebsart)", "desc": "0: Aus, 1: WW, 2: Heizen, 3: Heizen+WW, 4: Kühlen, 5: Kühlen+WW", "min": 0, "max": 5, "step": 1, "unit": "", "ro": false}, {"id": "p06", "code": "P06", "addr": 8196, "cat": "Basis", "title": "Hysterese Heizen/Kühlen (AC)", "desc": "Schalthysterese für Vorlauf/Rücklauf (1–15 °C)", "min": 1, "max": 15, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p07", "code": "P07", "addr": 8197, "cat": "Basis", "title": "Hysterese Warmwasser (DHW)", "desc": "Schalthysterese Warmwasserspeicher (1–15 °C)", "min": 1, "max": 15, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p08", "code": "P08", "addr": 8198, "cat": "Basis", "title": "Max. Heiztemperatur im Automatikmodus (AU)", "desc": "Obergrenze Vorlauf bei Heizkurve (35–75 °C)", "min": 35, "max": 75, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p09", "code": "P09", "addr": 8199, "cat": "Basis", "title": "Temperatur-Offset im Automatikmodus (AU)", "desc": "Parallelverschiebung der Heizkurve (-10 bis +10 °C)", "min": -10, "max": 10, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p10", "code": "P10", "addr": 8200, "cat": "Sterilisation", "title": "Legionellen-/Sterilisationsintervall", "desc": "Abstand zwischen Zyklen (1–99 Tage)", "min": 1, "max": 99, "step": 1, "unit": "", "ro": false}, {"id": "p11", "code": "P11", "addr": 8201, "cat": "Sterilisation", "title": "Sterilisation Startzeit", "desc": "Startstunde des Zyklus (0–23 Uhr)", "min": 0, "max": 23, "step": 1, "unit": "", "ro": false}, {"id": "p12", "code": "P12", "addr": 8202, "cat": "Sterilisation", "title": "Sterilisation Laufzeit", "desc": "Haltezeit auf Zieltemperatur (5–99 min)", "min": 5, "max": 99, "step": 1, "unit": "", "ro": false}, {"id": "p13", "code": "P13", "addr": 8203, "cat": "Sterilisation", "title": "Sterilisation Zieltemperatur", "desc": "Warmwasser-Zieltemperatur (50–70 °C)", "min": 50, "max": 70, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p14", "code": "P14", "addr": 8204, "cat": "Sterilisation", "title": "Sterilisation Betriebsart", "desc": "0: Automatik, 1: Manuell, 2: Deaktiviert", "min": 0, "max": 2, "step": 1, "unit": "", "ro": false}, {"id": "p15", "code": "P15", "addr": 8205, "cat": "Sterilisation", "title": "Nachtmodus (Flüsterbetrieb) Startzeit", "desc": "Startstunde Nachtabsenkung (0–23 Uhr)", "min": 0, "max": 23, "step": 1, "unit": "", "ro": false}, {"id": "p16", "code": "P16", "addr": 8206, "cat": "Sterilisation", "title": "Nachtmodus (Flüsterbetrieb) Endzeit", "desc": "Endstunde Nachtabsenkung (0–23 Uhr)", "min": 0, "max": 23, "step": 1, "unit": "", "ro": false}, {"id": "p17", "code": "P17", "addr": 8207, "cat": "Sterilisation", "title": "Nachtmodus aktivieren", "desc": "0: Aus, 1: Aktiv", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p18", "code": "P18", "addr": 8208, "cat": "Basis", "title": "Warmwasser Automatikfunktion (AU)", "desc": "0: Aus, 1: Aktiv", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p19", "code": "P19", "addr": 8209, "cat": "Basis", "title": "Heizen Automatikfunktion / Heizkurve (AU)", "desc": "0: Aus, 1: Aktiv", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p20", "code": "P20", "addr": 8210, "cat": "Pumpen", "title": "Betriebsart Umwälzpumpe", "desc": "0: Dauerlauf, 1: Stopp bei Solltemp., 2: 15 min aus / 1 min an", "min": 0, "max": 2, "step": 1, "unit": "", "ro": false}, {"id": "p21", "code": "P21", "addr": 8211, "cat": "Pumpen", "title": "Frostschutz-Laufzeit Wasserpumpe", "desc": "Pumpenlaufzeit im Frostschutz (5–50 min)", "min": 5, "max": 50, "step": 1, "unit": "min", "ro": false}, {"id": "p22", "code": "P22", "addr": 8212, "cat": "Heizstab", "title": "Start-Außentemp. Heizstab Heizen (AC)", "desc": "Außentemp. ab der E-Heizstab Heizen freigibt (-30 bis 20 °C)", "min": -30, "max": 20, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p23", "code": "P23", "addr": 8213, "cat": "Heizstab", "title": "Start-Außentemp. Heizstab Warmwasser (DHW)", "desc": "Außentemp. ab der E-Heizstab WW freigibt (-30 bis 20 °C)", "min": -30, "max": 20, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p24", "code": "P24", "addr": 8214, "cat": "Heizstab", "title": "Stopp-Hysterese Heizstab E1/E2", "desc": "Außentemp.-Hysterese zum Abschalten (1–15 °C)", "min": 1, "max": 15, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p25", "code": "P25", "addr": 8215, "cat": "Schutz", "title": "Frostschutz-Temperatur Heizkreis (AC)", "desc": "Grenzwert für Frostschutz-Aktivierung (-15 bis 5 °C)", "min": -15, "max": 5, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p26", "code": "P26", "addr": 8216, "cat": "Abtauung", "title": "Abtauintervall-Multiplikator", "desc": "0: kein Abtauen, 1/2/3/4: Multiplikator für P27", "min": 0, "max": 4, "step": 1, "unit": "", "ro": false}, {"id": "p27", "code": "P27", "addr": 8217, "cat": "Abtauung", "title": "Abtauzyklus (Basisintervall)", "desc": "Kompressorlaufzeit bis Abtauung (15–99 min, Standard: 50)", "min": 15, "max": 99, "step": 1, "unit": "min", "ro": false}, {"id": "p28", "code": "P28", "addr": 8218, "cat": "Abtauung", "title": "Abtaumodus", "desc": "0: Automatik, 1: Erzwungenes Abtauen (springt danach auf 0)", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p29", "code": "P29", "addr": 8219, "cat": "Abtauung", "title": "Abtau-Starttemperatur Verdampfer (C00)", "desc": "Max. Coil-Temp. für Abtaustart (-8 bis 5 °C, Standard: -3)", "min": -8, "max": 5, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p30", "code": "P30", "addr": 8220, "cat": "Abtauung", "title": "Abtau-Endtemperatur Verdampfer (C00)", "desc": "Ziel-Coil-Temp. zum Beenden (5–30 °C, Standard: 20)", "min": 5, "max": 30, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p31", "code": "P31", "addr": 8221, "cat": "Abtauung", "title": "Maximale Abtaudauer", "desc": "Sicherheits-Abbruchzeit (2–20 min, Standard: 12)", "min": 2, "max": 20, "step": 1, "unit": "min", "ro": false}, {"id": "p32", "code": "P32", "addr": 8222, "cat": "EEV", "title": "Regelungsart Haupt-Expansionsventil (EEV)", "desc": "0: Keine, 1: Tabelle, 2: Manuell, 3: Sauggas-ÜH, 4: Heißgas-ÜH", "min": 0, "max": 4, "step": 1, "unit": "", "ro": false}, {"id": "p33", "code": "P33", "addr": 8223, "cat": "EEV", "title": "EEV manuelle Öffnung Heizen", "desc": "Schrittzahl bei manuellem Modus (50–480 P)", "min": 50, "max": 480, "step": 1, "unit": "", "ro": false}, {"id": "p34", "code": "P34", "addr": 8224, "cat": "EEV", "title": "EEV manuelle Öffnung Kühlen", "desc": "Schrittzahl bei manuellem Modus (50–480 P)", "min": 50, "max": 480, "step": 1, "unit": "", "ro": false}, {"id": "p35", "code": "P35", "addr": 8225, "cat": "Basis", "title": "Max. Kompressor-Wassertemp. im WW-Betrieb", "desc": "Darüber nur noch E-Heizstab (0–70 °C)", "min": 0, "max": 70, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p36", "code": "P36", "addr": 8226, "cat": "Heizstab", "title": "Verzögerung zwischen Kompressor und E1-Start", "desc": "Reserviert / Einschaltverzögerung (0–999 min)", "min": 0, "max": 999, "step": 1, "unit": "min", "ro": false}, {"id": "p37", "code": "P37", "addr": 8227, "cat": "Kompressor", "title": "DC-Lüfter Regelvariable Heizen", "desc": "Regelparameter Lüfterdrehzahl Heizen (2–15 °C)", "min": 2, "max": 15, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p38", "code": "P38", "addr": 8228, "cat": "Kompressor", "title": "DC-Lüfter Regelvariable Kühlen", "desc": "Regelparameter Lüfterdrehzahl Kühlen (3–18 °C)", "min": 3, "max": 18, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p39", "code": "P39", "addr": 8229, "cat": "Kompressor", "title": "Inverter-Kompressormodell (reserviert)", "desc": "Werks-Modellcode (0–999)", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p40", "code": "P40", "addr": 8230, "cat": "Kompressor", "title": "Kompressor-Frequenzvorgabe Modus", "desc": "0: Manuell, 1: Automatik", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p41", "code": "P41", "addr": 8231, "cat": "Kompressor", "title": "Ölrückführungs-Frequenz Kompressor", "desc": "Frequenz im Ölrückführbetrieb (10–100 Hz)", "min": 10, "max": 100, "step": 1, "unit": "Hz", "ro": false}, {"id": "p42", "code": "P42", "addr": 8232, "cat": "Kompressor", "title": "Stromgrenze Hochfrequenz-Sperre", "desc": "Kein weiteres Hochregeln ab Strom (1–50 A)", "min": 1, "max": 50, "step": 0.1, "unit": "A", "ro": false}, {"id": "p43", "code": "P43", "addr": 8233, "cat": "Kompressor", "title": "Stromgrenze Frequenzreduktion", "desc": "Herunterregeln ab Strom (1–50 A)", "min": 1, "max": 50, "step": 0.1, "unit": "A", "ro": false}, {"id": "p44", "code": "P44", "addr": 8234, "cat": "Kompressor", "title": "Abschaltstrom Kompressor", "desc": "Sicherheitsabschaltung Überstrom (1–50 A)", "min": 1, "max": 50, "step": 0.1, "unit": "A", "ro": false}, {"id": "p45", "code": "P45", "addr": 8235, "cat": "Kompressor", "title": "Maximale Kompressorfrequenz", "desc": "Obergrenze Verdichter (50–120 Hz)", "min": 50, "max": 120, "step": 1, "unit": "Hz", "ro": false}, {"id": "p46", "code": "P46", "addr": 8236, "cat": "Kompressor", "title": "Minimale Kompressorfrequenz", "desc": "Untergrenze Verdichter (0–90 Hz)", "min": 0, "max": 90, "step": 1, "unit": "Hz", "ro": false}, {"id": "p47", "code": "P47", "addr": 8237, "cat": "Abtauung", "title": "Kompressorfrequenz beim Abtauen", "desc": "Ziel-Frequenz im Abtaubetrieb (30–90 Hz)", "min": 30, "max": 90, "step": 1, "unit": "Hz", "ro": false}, {"id": "p48", "code": "P48", "addr": 8238, "cat": "Kompressor", "title": "Max. Frequenz Warmwasserbetrieb", "desc": "2–10 (Anteil an max. eingestellter Frequenz)", "min": 2, "max": 10, "step": 1, "unit": "Hz", "ro": false}, {"id": "p49", "code": "P49", "addr": 8239, "cat": "EEV", "title": "Proportionalfaktor Heißgas-Überhitzung", "desc": "PID-P-Anteil EEV-Regelung (0–9,9)", "min": 0, "max": 9.9, "step": 0.1, "unit": "", "ro": false}, {"id": "p50", "code": "P50", "addr": 8240, "cat": "EEV", "title": "Differentialfaktor Heißgas-Überhitzung", "desc": "PID-D-Anteil EEV-Regelung (0–99)", "min": 0, "max": 99, "step": 1, "unit": "", "ro": false}, {"id": "p51", "code": "P51", "addr": 8241, "cat": "Schutz", "title": "Hochdruck-Grenze Boost-Sperre", "desc": "Kein Hochregeln oberhalb Druck (20–45 BarG)", "min": 20, "max": 45, "step": 0.1, "unit": "BarG", "ro": false}, {"id": "p52", "code": "P52", "addr": 8242, "cat": "Schutz", "title": "Hochdruck-Grenze Freigabe / Abtau-Limit", "desc": "Druckgrenze für Frequenzreduktion (20–45 BarG)", "min": 20, "max": 45, "step": 0.1, "unit": "BarG", "ro": false}, {"id": "p53", "code": "P53", "addr": 8243, "cat": "Schutz", "title": "Hochdruck-Schutzabschaltung", "desc": "Sicherheitsabschaltung Hochdruck (20–45 BarG)", "min": 20, "max": 45, "step": 0.1, "unit": "BarG", "ro": false}, {"id": "p54", "code": "P54", "addr": 8244, "cat": "Schutz", "title": "Niederdruck-Schutzabschaltung", "desc": "Sicherheitsabschaltung Niederdruck (0,1–1,0 BarG)", "min": 0.1, "max": 1.0, "step": 0.01, "unit": "BarG", "ro": false}, {"id": "p55", "code": "P55", "addr": 8245, "cat": "Schutz", "title": "Hochdruck-Schutz Rücksetzhysterese", "desc": "Druckabfall bis Wiederanlauf (1–10 BarG)", "min": 1, "max": 10, "step": 0.1, "unit": "BarG", "ro": false}, {"id": "p56", "code": "P56", "addr": 8246, "cat": "Schutz", "title": "Niederdruck-Schutz Rücksetzhysterese", "desc": "Druckanstieg bis Wiederanlauf (0,1–5,0 BarG)", "min": 0.1, "max": 5.0, "step": 0.01, "unit": "BarG", "ro": false}, {"id": "p57", "code": "P57", "addr": 8247, "cat": "Schutz", "title": "Max. Heißgastemperatur (Schutzabschaltung)", "desc": "Abschaltung bei zu hoher Druckgastemp. (100–125 °C)", "min": 100, "max": 125, "step": 1, "unit": "°C", "ro": false}, {"id": "p58", "code": "P58", "addr": 8248, "cat": "Pumpen", "title": "Soll-Spreizung für C1-Pumpendrehzahlregelung", "desc": "Ziel-ΔT der PWM-Umwälzpumpe (3–8 °C)", "min": 3, "max": 8, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p59", "code": "P59", "addr": 8249, "cat": "Pumpen", "title": "Mindestdrehzahl PWM-Wasserpumpe", "desc": "Minimalgeschwindigkeit der Pumpe (20–80 %, Schritte 10 %)", "min": 20, "max": 80, "step": 10, "unit": "%", "ro": false}, {"id": "p60", "code": "P60", "addr": 8250, "cat": "Kompressor", "title": "Maximale DC-Lüfterdrehzahl", "desc": "Obergrenze Ventilator (500–1500 RPM)", "min": 500, "max": 1500, "step": 10, "unit": "RPM", "ro": false}, {"id": "p61", "code": "P61", "addr": 8251, "cat": "Pumpen", "title": "Minimaler Wasserdurchfluss", "desc": "Strömungs-Untergrenze für Alarm (3–80 L/min)", "min": 3, "max": 80, "step": 1, "unit": "L/min", "ro": false}, {"id": "p62", "code": "P62", "addr": 8252, "cat": "Basis", "title": "AC-Funktionsauswahl", "desc": "0: Heizen & Kühlen, 1: nur Kühlen, 2: nur Heizen", "min": 0, "max": 2, "step": 1, "unit": "", "ro": false}, {"id": "p63", "code": "P63", "addr": 8253, "cat": "Basis", "title": "Warmwasser-Funktion (DHW) aktivieren", "desc": "0: Aus, 1: Aktiv", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p64", "code": "P64", "addr": 8254, "cat": "EEV", "title": "Minimale Öffnung Expansionsventil", "desc": "Untergrenze EEV-Schritte (0–480 P)", "min": 0, "max": 480, "step": 1, "unit": "", "ro": false}, {"id": "p65", "code": "P65", "addr": 8255, "cat": "Pumpen", "title": "Funktion Wasserpumpe C2", "desc": "0: Zusatzpumpe, 1: Innen-Umwälzpumpe", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p66", "code": "P66", "addr": 8256, "cat": "Basis", "title": "Wasserquelle / Luftkühlung Option", "desc": "0: Aus, 1: Aktiv", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p67", "code": "P67", "addr": 8257, "cat": "Basis", "title": "Raumthermostat-Regler (reserviert)", "desc": "0: Aus, 1: Aktiv", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p68", "code": "P68", "addr": 8258, "cat": "Pumpen", "title": "Durchflusssensor-Typ", "desc": "0: Strömungsschalter, 1: Durchflussmesser", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p69", "code": "P69", "addr": 8259, "cat": "Kompressor", "title": "Lüfter-Typ", "desc": "0: AC, 1: 1. DC, 2: 2. DC, 3: Zwei DC-Lüfter", "min": 0, "max": 3, "step": 1, "unit": "", "ro": false}, {"id": "p70", "code": "P70", "addr": 8260, "cat": "Basis", "title": "Speicher nach Stromausfall (Auto-Restart)", "desc": "0: Aus, 1: Aktiv (stellt letzten Zustand wieder her)", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p71", "code": "P71", "addr": 8261, "cat": "Kompressor", "title": "DC-Lüfter Drehzahlregelung", "desc": "0: Manuell, 1: Automatik", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p72", "code": "P72", "addr": 8262, "cat": "Kompressor", "title": "DC-Lüfter manuelle Drehzahl", "desc": "Vorgabe bei manuellem Lüfterbetrieb (0–1500 RPM)", "min": 0, "max": 1500, "step": 10, "unit": "RPM", "ro": false}, {"id": "p73", "code": "P73", "addr": 8263, "cat": "Schutz", "title": "Drucksensor-Typ", "desc": "0: Drucksensor (analog), 1: Druckschalter", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p74", "code": "P74", "addr": 8264, "cat": "EEV", "title": "EVI-Ventil (Enthalpie-Einspritzung) Modus", "desc": "0: Keine, 1: Tabelle, 2: Manuell, 3: Automatik", "min": 0, "max": 3, "step": 1, "unit": "", "ro": false}, {"id": "p75", "code": "P75", "addr": 8265, "cat": "EEV", "title": "EVI-Ventil Start-/Handöffnung Heizen", "desc": "Schrittzahl Heizen (40–480 P)", "min": 40, "max": 480, "step": 1, "unit": "", "ro": false}, {"id": "p76", "code": "P76", "addr": 8266, "cat": "EEV", "title": "EVI-Ventil Start-/Handöffnung Kühlen", "desc": "Schrittzahl Kühlen (40–480 P)", "min": 40, "max": 480, "step": 1, "unit": "", "ro": false}, {"id": "p77", "code": "P77", "addr": 8267, "cat": "EEV", "title": "EVI-Ventil Ziel-Überhitzung Heizen", "desc": "Soll-Überhitzung Einspritzung (-5 bis 10 °C)", "min": -5, "max": 10, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p78", "code": "P78", "addr": 8268, "cat": "EEV", "title": "EVI-Ventil Ziel-Überhitzung Kühlen", "desc": "Soll-Überhitzung Einspritzung (-5 bis 10 °C)", "min": -5, "max": 10, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p79", "code": "P79", "addr": 8269, "cat": "Basis", "title": "WLAN Daten-Upload-Intervall", "desc": "Sendeintervall Cloud-Modul (Sekunden)", "min": 1, "max": 3600, "step": 1, "unit": "s", "ro": false}, {"id": "p80", "code": "P80", "addr": 8270, "cat": "Kompressor", "title": "Koeffizient min. Kompressorfrequenz", "desc": "Berechnungsfaktor Minimalfrequenz (0–10)", "min": 0, "max": 10, "step": 0.1, "unit": "", "ro": false}, {"id": "p81", "code": "P81", "addr": 8271, "cat": "Heizstab", "title": "Funktionsmodus E1/E2 (Zusatzheizung)", "desc": "0: E-Heizstab, 1: 2. Wärmequelle, 2: Komb. E-Heizer, 3: Komb. Kessel", "min": 0, "max": 3, "step": 1, "unit": "", "ro": false}, {"id": "p82", "code": "P82", "addr": 8272, "cat": "Heizstab", "title": "Start-Außentemp. 2. Wärmequelle", "desc": "Bivalenzpunkt (≤ -15 °C stoppt WP, -30 bis 20 °C)", "min": -30, "max": 20, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p83", "code": "P83", "addr": 8273, "cat": "Pumpen", "title": "WW-Zirkulationspumpe Modus (C3 bei P88=1)", "desc": "0: Aus, 1: Zeitgesteuert, 2: ΔT, 3: Zeit + ΔT", "min": 0, "max": 3, "step": 1, "unit": "", "ro": false}, {"id": "p84", "code": "P84", "addr": 8274, "cat": "Pumpen", "title": "WW-Zirkulationspumpe Einschalt-ΔT", "desc": "Temperaturdifferenz bei P83=2/3 (4–20 °C)", "min": 4, "max": 20, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p85", "code": "P85", "addr": 8275, "cat": "Abtauung", "title": "Max. Außentemperatur für Abtauung (C02)", "desc": "Nur unterhalb dieser Temp. wird abgetaut (0–20 °C)", "min": 0, "max": 20, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p86", "code": "P86", "addr": 8276, "cat": "Abtauung", "title": "Abtau-ΔT1 (Umgebung − Coil) bei C02 ≥ -7 °C", "desc": "Erforderliche Temp.-Differenz (0–20 °C)", "min": 0, "max": 20, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p87", "code": "P87", "addr": 8277, "cat": "Schutz", "title": "Werkseinstellungen wiederherstellen", "desc": "READ-ONLY (Schutz): 1 im Aus-Zustand setzt alles zurück!", "min": 0, "max": 1, "step": 1, "unit": "", "ro": true}, {"id": "p88", "code": "P88", "addr": 8278, "cat": "Pumpen", "title": "Funktion Wasserpumpe C3", "desc": "0: WW-Zusatzpumpe, 1: WW-Zirkulationspumpe", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p89", "code": "P89", "addr": 8279, "cat": "EEV", "title": "Proportionalfaktor Sauggas-Überhitzung", "desc": "PID-P-Anteil Sauggas-Regelung (0–20)", "min": 0, "max": 20, "step": 0.1, "unit": "", "ro": false}, {"id": "p90", "code": "P90", "addr": 8280, "cat": "EEV", "title": "Differentialfaktor Sauggas-Überhitzung", "desc": "PID-D-Anteil Sauggas-Regelung (0–20)", "min": 0, "max": 20, "step": 1, "unit": "", "ro": false}, {"id": "p91", "code": "P91", "addr": 8281, "cat": "Abtauung", "title": "Abtau-ΔT2 (Umgebung − Coil) bei C02 < -7 °C", "desc": "Erforderliche Temp.-Differenz bei starkem Frost (0–20 °C)", "min": 0, "max": 20, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p92", "code": "P92", "addr": 8282, "cat": "EEV", "title": "Ziel-Sauggasüberhitzung Heizen (Außen ≤ -5 °C)", "desc": "Soll-Überhitzung bei Kälte (-5 bis 10 °C)", "min": -5, "max": 10, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p93", "code": "P93", "addr": 8283, "cat": "EEV", "title": "Ziel-Sauggasüberhitzung Heizen (-5 bis 5 °C)", "desc": "Soll-Überhitzung mittlerer Bereich (-5 bis 10 °C)", "min": -5, "max": 10, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p94", "code": "P94", "addr": 8284, "cat": "EEV", "title": "Ziel-Sauggasüberhitzung Heizen (Außen > 25 °C)", "desc": "Soll-Überhitzung warmer Bereich (-5 bis 10 °C)", "min": -5, "max": 10, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p95", "code": "P95", "addr": 8285, "cat": "EEV", "title": "Ziel-Sauggasüberhitzung Kühlen", "desc": "Soll-Überhitzung Kühlbetrieb (-5 bis 10 °C)", "min": -5, "max": 10, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p96", "code": "P96", "addr": 8286, "cat": "EEV", "title": "Ziel-Sauggasüberhitzung Heizen (25–45 °C)", "desc": "Soll-Überhitzung hoher Bereich (-5 bis 10 °C)", "min": -5, "max": 10, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p97", "code": "P97", "addr": 8287, "cat": "Kompressor", "title": "Parameter 96 (Frequenzparameter)", "desc": "Einstellbereich 10–100 Hz", "min": 10, "max": 100, "step": 1, "unit": "Hz", "ro": false}, {"id": "p98", "code": "P98", "addr": 8288, "cat": "Pumpen", "title": "Steuersignal G1-Ventil invertieren", "desc": "0: Normal, 1: Invertiert", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p99", "code": "P99", "addr": 8289, "cat": "Pumpen", "title": "Steuersignal G2-Ventil invertieren", "desc": "0: Normal, 1: Invertiert", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p100", "code": "P100", "addr": 8290, "cat": "Pumpen", "title": "Steuersignal G3-Ventil invertieren", "desc": "0: Normal, 1: Invertiert", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p101", "code": "P101", "addr": 8291, "cat": "Abtauung", "title": "EEV-Öffnung beim Abtauen", "desc": "Ventilschritte während Abtauung (0–480 P)", "min": 0, "max": 480, "step": 1, "unit": "", "ro": false}, {"id": "p102", "code": "P102", "addr": 8292, "cat": "Schutz", "title": "Max. Spreizung Vor-/Rücklauf (Schutz)", "desc": "Abschaltgrenze zu hohe Spreizung (8–20 °C)", "min": 8, "max": 20, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p103", "code": "P103", "addr": 8293, "cat": "EEV", "title": "EEV-Haltezeit Startöffnung", "desc": "Dauer der festen Startöffnung (0–300 s)", "min": 0, "max": 300, "step": 1, "unit": "s", "ro": false}, {"id": "p104", "code": "P104", "addr": 8294, "cat": "Kompressor", "title": "Startfrequenz für Leistungsberechnung", "desc": "Anfangsfrequenz AC-Regelung (20–60 Hz)", "min": 20, "max": 60, "step": 1, "unit": "Hz", "ro": false}, {"id": "p105", "code": "P105", "addr": 8194, "cat": "Kompressor", "title": "Kompressor Hochlauf-Plattformfrequenz A", "desc": "Zwischenfrequenz beim Anlauf (20–60 Hz)", "min": 20, "max": 60, "step": 1, "unit": "Hz", "ro": false}, {"id": "p106", "code": "P106", "addr": 8195, "cat": "Kompressor", "title": "Kompressor Plattform-Haltezeit A", "desc": "Verweilzeit auf Plattform A (0–300 s)", "min": 0, "max": 300, "step": 1, "unit": "s", "ro": false}, {"id": "p107", "code": "P107", "addr": 8295, "cat": "Basis", "title": "PRt Berechnungswert", "desc": "Regelparameter (1–100)", "min": 1, "max": 100, "step": 1, "unit": "", "ro": false}, {"id": "p108", "code": "P108", "addr": 8296, "cat": "Basis", "title": "RS485 Monitoring-Adresse", "desc": "Modbus-Adresse (0–999)", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p109", "code": "P109", "addr": 8297, "cat": "Schutz", "title": "Heißgastemp. Stufe 1 (Frequenzlimit)", "desc": "1. Begrenzungsschwelle Druckgas (80–125 °C)", "min": 80, "max": 125, "step": 1, "unit": "°C", "ro": false}, {"id": "p110", "code": "P110", "addr": 8298, "cat": "Schutz", "title": "Heißgastemp. Stufe 2 (Frequenzlimit)", "desc": "2. Begrenzungsschwelle Druckgas (80–125 °C)", "min": 80, "max": 125, "step": 1, "unit": "°C", "ro": false}, {"id": "p111", "code": "P111", "addr": 8299, "cat": "Schutz", "title": "Heißgastemp. Stufe 3 (Frequenzlimit)", "desc": "3. Begrenzungsschwelle Druckgas (80–125 °C)", "min": 80, "max": 125, "step": 1, "unit": "°C", "ro": false}, {"id": "p112", "code": "P112", "addr": 8300, "cat": "EEV", "title": "EEV-Nachregeltemp. bei hohem Heißgas", "desc": "Starttemp. EEV-Kühlung (80–125 °C)", "min": 80, "max": 125, "step": 1, "unit": "°C", "ro": false}, {"id": "p113", "code": "P113", "addr": 8301, "cat": "EEV", "title": "EEV-Nachregelzeit bei hohem Heißgas", "desc": "Regelintervall (1–120 s)", "min": 1, "max": 120, "step": 1, "unit": "s", "ro": false}, {"id": "p114", "code": "P114", "addr": 8302, "cat": "Kompressor", "title": "Frequenzreduktion nach Erreichen Solltemp.", "desc": "Prozentuale Absenkung (0–60 %)", "min": 0, "max": 60, "step": 1, "unit": "%", "ro": false}, {"id": "p115", "code": "P115", "addr": 8303, "cat": "Schutz", "title": "Max. Vorlauftemperatur (Schutzabschaltung)", "desc": "Übertemperaturschutz Austrittswasser (70–90 °C)", "min": 70, "max": 90, "step": 1, "unit": "°C", "ro": false}, {"id": "p116", "code": "P116", "addr": 8304, "cat": "Heizstab", "title": "Schalter Berechnung el. Zusatzheizung", "desc": "Aktivierung Energieberechnung Heizstab", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p117", "code": "P117", "addr": 8305, "cat": "Heizstab", "title": "Leistung E0 Elektroheizung", "desc": "Nennleistung für Energieberechnung", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p118", "code": "P118", "addr": 8306, "cat": "Heizstab", "title": "Leistung E1 Elektroheizung", "desc": "Nennleistung Stufe 1 für Energieberechnung", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p119", "code": "P119", "addr": 8307, "cat": "Heizstab", "title": "Leistung E2 Elektroheizung", "desc": "Nennleistung Stufe 2 für Energieberechnung", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p120", "code": "P120", "addr": 8308, "cat": "Heizstab", "title": "Reserve-Parameter (P120)", "desc": "Hersteller-Reserve", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p121", "code": "P121", "addr": 8311, "cat": "Estrich & PV", "title": "PV-Aktivierung", "desc": "Aktivierung Photovoltaik-Modus", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p122", "code": "P122", "addr": 8312, "cat": "Estrich & PV", "title": "Estrichtrocknungsprogramm", "desc": "Aktivierung / Auswahl Estrichprogramm", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p123", "code": "P123", "addr": 8313, "cat": "Estrich & PV", "title": "Estrich 1. Phase Dauer", "desc": "Dauer Phase 1 (Tage)", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p124", "code": "P124", "addr": 8314, "cat": "Estrich & PV", "title": "Estrich 1. Phase Starttemperatur", "desc": "Vorlauf-Starttemp. Phase 1", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p125", "code": "P125", "addr": 8315, "cat": "Estrich & PV", "title": "Estrich 1. Phase Endtemperatur", "desc": "Vorlauf-Endtemp. Phase 1", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p126", "code": "P126", "addr": 8316, "cat": "Estrich & PV", "title": "Estrich 2. Phase Dauer", "desc": "Dauer Phase 2 (Tage)", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p127", "code": "P127", "addr": 8317, "cat": "Estrich & PV", "title": "Estrich 2. Phase Starttemperatur", "desc": "Vorlauf-Starttemp. Phase 2", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p128", "code": "P128", "addr": 8318, "cat": "Estrich & PV", "title": "Estrich 2. Phase Endtemperatur", "desc": "Vorlauf-Endtemp. Phase 2", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p129", "code": "P129", "addr": 8319, "cat": "Estrich & PV", "title": "Estrich 3. Phase Dauer", "desc": "Dauer Phase 3 (Tage)", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p130", "code": "P130", "addr": 8320, "cat": "Estrich & PV", "title": "Estrich 3. Phase Starttemperatur", "desc": "Vorlauf-Starttemp. Phase 3", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p131", "code": "P131", "addr": 8321, "cat": "Estrich & PV", "title": "Estrich 3. Phase Endtemperatur", "desc": "Vorlauf-Endtemp. Phase 3", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p132", "code": "P132", "addr": 8322, "cat": "Estrich & PV", "title": "Estrich 4. Phase Dauer", "desc": "Dauer Phase 4 (Tage)", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p133", "code": "P133", "addr": 8323, "cat": "Estrich & PV", "title": "Estrich 4. Phase Starttemperatur", "desc": "Vorlauf-Starttemp. Phase 4", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p134", "code": "P134", "addr": 8324, "cat": "Estrich & PV", "title": "Estrich 4. Phase Endtemperatur", "desc": "Vorlauf-Endtemp. Phase 4", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p135", "code": "P135", "addr": 8325, "cat": "Basis", "title": "AU Heizen Grenztemperatur", "desc": "Obergrenze Heizbetrieb im Automatikmodus", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p136", "code": "P136", "addr": 8326, "cat": "Basis", "title": "AU Heizen Wiedereinschalttemperatur", "desc": "Rücksetztemperatur Heizbetrieb im Automatikmodus", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}];

const AVARMA_CATEGORIES = [
  "Alle",
  "Basis",
  "Abtauung",
  "Pumpen",
  "Kompressor",
  "EEV",
  "Heizstab",
  "Sterilisation",
  "Estrich & PV",
  "Schutz",
];

class AvarmaParameterCard extends HTMLElement {
  static getStubConfig() {
    return { prefix: "avarma" };
  }

  getGridOptions() {
    return {
      columns: 24,
      min_columns: 12,
      rows: 12,
      min_rows: 6,
    };
  }

  setConfig(config) {
    this._config = {
      prefix: "avarma",
      alt_prefix: "",
      ...config,
    };
    this._search = "";
    this._category = "Alle";
    this._dirty = {};
    this._savedFlash = {};
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
      this._renderShell();
    }
    if (this._hass) {
      this._updateUI();
    }
  }

  set hass(hass) {
    this._hass = hass;
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
      this._renderShell();
    }
    this._updateUI();
  }

  getCardSize() {
    return 12;
  }

  _prefixes() {
    return [this._config.prefix, this._config.alt_prefix, "avarma"].filter(Boolean);
  }

  _findLockSwitch() {
    const states = (this._hass && this._hass.states) || {};
    const allKeys = Object.keys(states);
    for (const p of this._prefixes()) {
      const exact = `switch.${p}_p_parameter_schreiben_entsperren`;
      if (exact in states) return exact;
      const fuzzy = allKeys.find(
        (k) => k.startsWith(`switch.${p}_`) && k.includes("schreiben_entsperren")
      );
      if (fuzzy) return fuzzy;
    }
    return null;
  }

  _findParamEntity(pid) {
    const states = (this._hass && this._hass.states) || {};
    const allKeys = Object.keys(states);
    for (const dom of ["number", "sensor"]) {
      for (const p of this._prefixes()) {
        const needle = `${dom}.${p}_${pid}_`;
        const found = allKeys.find((k) => k.startsWith(needle));
        if (found) return { eid: found, domain: dom, stateObj: states[found] };
      }
    }
    return { eid: null, domain: null, stateObj: null };
  }

  _openMoreInfo(eid) {
    if (!eid) return;
    this.dispatchEvent(
      new CustomEvent("hass-more-info", {
        bubbles: true,
        composed: true,
        detail: { entityId: eid },
      })
    );
  }

  _fmtVal(raw, step, unit) {
    if (raw === null || raw === undefined || raw === "unavailable" || raw === "unknown") {
      return "--";
    }
    const num = Number(raw);
    if (Number.isNaN(num)) return String(raw);
    const dec = step < 0.1 ? 2 : step < 1 ? 1 : 0;
    const s = num.toFixed(dec).replace(".", ",");
    return unit ? `${s} ${unit}` : s;
  }

  async _toggleLock() {
    const eid = this._findLockSwitch();
    if (!eid || !this._hass) return;
    const isOn = this._hass.states[eid]?.state === "on";
    await this._hass.callService("switch", isOn ? "turn_off" : "turn_on", {
      entity_id: eid,
    });
  }

  async _saveParam(param, inputEl, btnEl) {
    if (!this._hass || param.ro) return;
    const lockEid = this._findLockSwitch();
    if (lockEid && this._hass.states[lockEid]?.state !== "on") return;

    const info = this._findParamEntity(param.id);
    if (!info.eid || info.domain !== "number") return;

    const rawVal = inputEl.value.replace(",", ".");
    const num = Number(rawVal);
    if (Number.isNaN(num) || num < param.min || num > param.max) {
      inputEl.style.borderColor = "#ef4444";
      return;
    }
    inputEl.style.borderColor = "#334155";
    delete this._dirty[param.id];

    btnEl.disabled = true;
    btnEl.textContent = "...";
    try {
      await this._hass.callService("number", "set_value", {
        entity_id: info.eid,
        value: num,
      });
      this._savedFlash[param.id] = Date.now();
      btnEl.textContent = "✓ OK";
      btnEl.classList.add("saved");
      setTimeout(() => {
        btnEl.textContent = "Speichern";
        btnEl.classList.remove("saved");
        btnEl.disabled = false;
      }, 1600);
    } catch (err) {
      btnEl.textContent = "Fehler";
      setTimeout(() => {
        btnEl.textContent = "Speichern";
        btnEl.disabled = false;
      }, 1800);
    }
  }

  _renderShell() {
    const catBtns = AVARMA_CATEGORIES.map(
      (c) => `<button class="cat-btn${c === "Alle" ? " active" : ""}" data-cat="${c}">${c}</button>`
    ).join("");

    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; }
        ha-card {
          background: #0f1217;
          border: 1px solid #232a35;
          border-radius: 16px;
          padding: 16px 18px;
          color: #f1f5f9;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          box-sizing: border-box;
        }
        .top-bar {
          display: flex;
          flex-wrap: wrap;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          padding-bottom: 12px;
          border-bottom: 1px solid #1e2530;
          margin-bottom: 12px;
        }
        .title { font-size: 20px; font-weight: 700; color: #f3f4f6; }
        .sub { font-size: 12.5px; color: #94a3b8; margin-top: 2px; }
        .lock-bar {
          display: inline-flex;
          align-items: center;
          gap: 10px;
          padding: 7px 14px;
          border-radius: 999px;
          border: 1.5px solid #ef4444;
          background: #2b1418;
          color: #fca5a5;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.2s ease;
        }
        .lock-bar.unlocked {
          border-color: #22c55e;
          background: #132a1d;
          color: #4ade80;
        }
        .lock-bar.missing {
          border-color: #475569;
          background: #141922;
          color: #94a3b8;
          cursor: default;
        }
        .controls {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
          align-items: center;
          margin-bottom: 12px;
        }
        .search-box {
          flex: 1 1 240px;
          min-width: 200px;
          background: #141922;
          border: 1px solid #2b3444;
          border-radius: 10px;
          padding: 8px 12px;
          color: #f1f5f9;
          font-size: 13.5px;
          outline: none;
        }
        .search-box:focus { border-color: #38bdf8; }
        .cats {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .cat-btn {
          background: #141922;
          border: 1px solid #252f3f;
          color: #cbd5e1;
          border-radius: 999px;
          padding: 5px 11px;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
        }
        .cat-btn.active {
          background: #2563eb;
          border-color: #3b82f6;
          color: #ffffff;
        }
        .count-info {
          font-size: 12px;
          color: #64748b;
          margin-bottom: 8px;
        }
        .table-wrap {
          overflow-x: auto;
          border: 1px solid #1e2530;
          border-radius: 12px;
          background: #121720;
        }
        table {
          width: 100%;
          border-collapse: collapse;
          font-size: 13px;
        }
        thead th {
          text-align: left;
          padding: 10px 12px;
          background: #18202c;
          color: #94a3b8;
          font-size: 12px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.03em;
          border-bottom: 1px solid #232c3b;
          white-space: nowrap;
        }
        tbody tr {
          border-bottom: 1px solid #1b2230;
        }
        tbody tr:hover {
          background: #171e29;
        }
        td {
          padding: 9px 12px;
          vertical-align: middle;
        }
        .col-code {
          white-space: nowrap;
          font-weight: 700;
          color: #38bdf8;
          cursor: pointer;
          width: 72px;
        }
        .addr-tag {
          display: block;
          font-size: 10.5px;
          font-weight: 500;
          color: #64748b;
        }
        .p-title {
          font-weight: 600;
          color: #f1f5f9;
        }
        .p-desc {
          font-size: 11.5px;
          color: #94a3b8;
          margin-top: 2px;
        }
        .cat-pill {
          display: inline-block;
          font-size: 10.5px;
          padding: 2px 7px;
          border-radius: 999px;
          background: #1b2434;
          color: #93c5fd;
          margin-left: 6px;
          font-weight: 600;
        }
        .col-val {
          white-space: nowrap;
          font-weight: 700;
          font-size: 14px;
          color: #e2e8f0;
          text-align: right;
        }
        .col-range {
          white-space: nowrap;
          font-size: 11.5px;
          color: #64748b;
        }
        .edit-wrap {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          white-space: nowrap;
        }
        .num-in {
          width: 76px;
          background: #0d1117;
          border: 1px solid #334155;
          border-radius: 7px;
          padding: 5px 8px;
          color: #f8fafc;
          font-size: 13px;
          font-weight: 600;
          text-align: right;
        }
        .num-in:disabled {
          opacity: 0.45;
          cursor: not-allowed;
        }
        .save-btn {
          background: #2563eb;
          border: none;
          color: #ffffff;
          border-radius: 7px;
          padding: 6px 10px;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
        }
        .save-btn:hover:not(:disabled) { background: #1d4ed8; }
        .save-btn:disabled {
          background: #1e293b;
          color: #64748b;
          cursor: not-allowed;
        }
        .save-btn.saved {
          background: #16a34a;
          color: #ffffff;
        }
        .ro-badge {
          display: inline-block;
          font-size: 11.5px;
          font-weight: 700;
          color: #f59e0b;
          background: #2a1f0f;
          border: 1px solid #92400e;
          border-radius: 999px;
          padding: 3px 9px;
          white-space: nowrap;
        }
      </style>
      <ha-card>
        <div class="top-bar">
          <div>
            <div class="title">Avarma Parameter-Tabelle (P00–P136)</div>
            <div class="sub">Modbus Register 0x2000 • Alle 133 Engineering-Parameter mit Doku-Erklärung</div>
          </div>
          <button id="lock-btn" class="lock-bar">🔒 Schreibschutz aktiv — zum Ändern klicken</button>
        </div>

        <div class="controls">
          <input id="search-in" class="search-box" type="search" placeholder="Suche nach Code oder Begriff (z. B. P27, Abtau, Pumpe, EEV, Heizstab)..." />
          <div class="cats" id="cat-bar">${catBtns}</div>
        </div>

        <div id="count-info" class="count-info">133 Parameter</div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Param.</th>
                <th>Bezeichnung &amp; Erklärung</th>
                <th style="text-align:right">Ist-Wert</th>
                <th>Bereich</th>
                <th>Ändern</th>
              </tr>
            </thead>
            <tbody id="param-tbody"></tbody>
          </table>
        </div>
      </ha-card>
    `;

    this.shadowRoot.getElementById("lock-btn").addEventListener("click", () => this._toggleLock());

    this.shadowRoot.getElementById("search-in").addEventListener("input", (e) => {
      this._search = e.target.value.trim().toLowerCase();
      this._renderRows();
    });

    this.shadowRoot.getElementById("cat-bar").addEventListener("click", (e) => {
      const btn = e.target.closest(".cat-btn");
      if (!btn) return;
      this._category = btn.dataset.cat;
      this.shadowRoot.querySelectorAll(".cat-btn").forEach((b) =>
        b.classList.toggle("active", b.dataset.cat === this._category)
      );
      this._renderRows();
    });

    this._renderRows();
  }

  _getFilteredParams() {
    return AVARMA_P_PARAMS.filter((p) => {
      if (this._category !== "Alle" && p.cat !== this._category) return false;
      if (this._search) {
        const hay = `${p.code} ${p.addr} ${p.title} ${p.desc} ${p.cat}`.toLowerCase();
        if (!hay.includes(this._search)) return false;
      }
      return true;
    });
  }

  _renderRows() {
    const tbody = this.shadowRoot.getElementById("param-tbody");
    if (!tbody) return;
    const list = this._getFilteredParams();
    const countInfo = this.shadowRoot.getElementById("count-info");
    if (countInfo) {
      countInfo.textContent = `${list.length} von ${AVARMA_P_PARAMS.length} Parametern angezeigt`;
    }

    tbody.innerHTML = list
      .map(
        (p) => `
      <tr data-pid="${p.id}">
        <td class="col-code" data-code="${p.id}">
          ${p.code}
          <span class="addr-tag">${p.addr}</span>
        </td>
        <td>
          <div class="p-title">${p.title}<span class="cat-pill">${p.cat}</span></div>
          <div class="p-desc">${p.desc}</div>
        </td>
        <td class="col-val" id="val-${p.id}">--</td>
        <td class="col-range">${p.min}…${p.max}${p.unit ? " " + p.unit : ""}</td>
        <td>
          ${
            p.ro
              ? `<span class="ro-badge">🔒 Read-Only</span>`
              : `<div class="edit-wrap">
                  <input class="num-in" id="in-${p.id}" type="number" min="${p.min}" max="${p.max}" step="${p.step}" disabled />
                  <button class="save-btn" id="btn-${p.id}" disabled>Speichern</button>
                </div>`
          }
        </td>
      </tr>`
      )
      .join("");

    // Events für jede Zeile binden
    for (const p of list) {
      const codeCell = tbody.querySelector(`[data-code="${p.id}"]`);
      if (codeCell) {
        codeCell.addEventListener("click", () => {
          const info = this._findParamEntity(p.id);
          if (info.eid) this._openMoreInfo(info.eid);
        });
      }
      if (!p.ro) {
        const inputEl = this.shadowRoot.getElementById(`in-${p.id}`);
        const btnEl = this.shadowRoot.getElementById(`btn-${p.id}`);
        if (inputEl && btnEl) {
          inputEl.addEventListener("input", () => {
            this._dirty[p.id] = inputEl.value;
          });
          inputEl.addEventListener("keydown", (e) => {
            if (e.key === "Enter") this._saveParam(p, inputEl, btnEl);
          });
          btnEl.addEventListener("click", () => this._saveParam(p, inputEl, btnEl));
        }
      }
    }

    if (this._hass) this._updateUI();
  }

  _updateUI() {
    if (!this._hass || !this.shadowRoot) return;

    // 1. Schreibschutz-Schalter aktualisieren
    const lockBtn = this.shadowRoot.getElementById("lock-btn");
    const lockEid = this._findLockSwitch();
    let unlocked = false;
    if (lockBtn) {
      if (!lockEid) {
        lockBtn.className = "lock-bar missing";
        lockBtn.textContent = "ℹ️ Nur-Lese-Modus (kein Schreibschutz-Schalter gefunden)";
      } else {
        unlocked = this._hass.states[lockEid]?.state === "on";
        lockBtn.className = unlocked ? "lock-bar unlocked" : "lock-bar";
        lockBtn.textContent = unlocked
          ? "🔓 Schreiben entsperrt (Auto-Lock 5 min) — zum Sperren klicken"
          : "🔒 Schreibschutz aktiv — zum Entsperren klicken";
      }
    }

    // 2. Alle sichtbaren Zeilen mit Live-Werten befüllen
    const list = this._getFilteredParams();
    for (const p of list) {
      const info = this._findParamEntity(p.id);
      const valCell = this.shadowRoot.getElementById(`val-${p.id}`);
      const raw = info.stateObj ? info.stateObj.state : null;
      if (valCell) {
        valCell.textContent = this._fmtVal(raw, p.step, p.unit);
      }
      if (!p.ro) {
        const inputEl = this.shadowRoot.getElementById(`in-${p.id}`);
        const btnEl = this.shadowRoot.getElementById(`btn-${p.id}`);
        const canWrite = unlocked && info.domain === "number";
        if (inputEl) {
          inputEl.disabled = !canWrite;
          if (!(p.id in this._dirty) && document.activeElement !== inputEl && this.shadowRoot.activeElement !== inputEl) {
            const num = Number(raw);
            inputEl.value = raw !== null && !Number.isNaN(num) ? String(num) : "";
          }
        }
        if (btnEl && !btnEl.classList.contains("saved")) {
          btnEl.disabled = !canWrite;
        }
      }
    }
  }
}

customElements.define("avarma-parameter-card", AvarmaParameterCard);

window.customCards = window.customCards || [];
window.customCards.push({
  type: "avarma-parameter-card",
  name: "Avarma Parameter-Tabelle",
  description: "Übersicht & geschützte Bearbeitung aller Parameter P00-P136",
});
