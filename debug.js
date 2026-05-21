import puppeteer from 'puppeteer';

(async () => {
    const browser = await puppeteer.launch();
    const page = await browser.newPage();
    
    page.on('console', msg => console.log('BROWSER CONSOLE:', msg.text()));

    await page.goto('http://localhost:5173/');
    await page.waitForSelector('#btn-start');
    await page.click('#btn-start');
    
    // Wait for animation to theoretically finish
    await new Promise(r => setTimeout(r, 6000));

    const debugInfo = await page.evaluate(() => {
        return {
            gameState: window.game.state,
            currentPlayerIndex: window.game.currentPlayerIndex,
            activePlayersLength: window.game.getActivePlayers().length,
            actionPanelClass: document.getElementById('action-panel').className,
            eventLog: document.getElementById('event-log').innerText
        };
    });

    console.log("DEBUG INFO:", JSON.stringify(debugInfo, null, 2));

    await browser.close();
})();
