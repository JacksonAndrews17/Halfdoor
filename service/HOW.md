# How Halfdoor online works

Ask Claude about a document without giving Claude the document.

1. Tell Claude what you want to know. Claude gives you a link to this site, and in many chats a card with a button that opens it.
2. Open it and choose your document: Word, Excel, PDF, text, or a photo or scan of a page. It is opened by your browser and is not uploaded.
3. Your browser finds the few lines that bear on your question and replaces names, contact details, reference numbers and many health words with labels such as [name 1]. Two small models do this, inside your browser. You see the lines as soon as they are found, and the page goes on looking for private details. Nothing can be sent until that is done.
4. You read those lines. If Halfdoor isn't sure whether a word is private, it asks you before you can send. You can skip these questions, or turn them off, after one warning. Only you can do that, on the page. Claude can't. You can show or hide any detail, add or take out lines, add the whole document, or send nothing. If your question is about health, the page asks whether to show the health details. The lines are always your document's own words.
5. Press **Send to Claude**, go back to your chat and press **Continue** on the card, or say it's sent. Claude works out the answer from the lines you sent.

## When a document is long

The page tells you how long is left. If it will take more than about half a minute, you can wait, or read only some pages. What was already read is kept. Claude is told that it heard about only those pages.

You can also have Halfdoor look for private details only around the lines you're sending. It is quicker, and it can miss a name that is only clear from another page. In our tests 31 of 1,359 details were then readable before anyone checked, and 28 without it. Those documents were three pages at most, so a long one can do worse. Halfdoor never chooses this by itself.

## Answering on your own computer

On a computer with a good graphics chip and at least 16 GB of memory, in Chrome or Edge, the page also offers to answer by itself. Nothing then goes to Claude, unless you decide to send the lines after all. A larger model does this, Gemma 4 E2B by Google. Your browser downloads it once, 2.4 GB, and only after you press the button that says so. If the connection breaks off or you close the page, the download goes on later from where it stopped. You can remove it again on the first screen.

It suits facts such as amounts, dates and names. It is weaker at "why" questions and long lists, and Claude is better at advice and writing. **It can be wrong.** In a small trial with 40 questions about invented documents, 30 answers were right, 8 were incomplete and 2 were wrong. The page shows the lines to check the answer against. In a long document the model reads only the parts around those lines, and the page tells you so.

## Light or Standard

Halfdoor looks for private details at one of two levels. **Standard** suits most computers. **Light** is quicker and smaller. In our newest test Light missed about as much, and it hid more ordinary words.

Halfdoor picks Light on a phone, on a light or slow computer, and for a document that would take long. It always says which one it uses and why, and you can change it at any time. Once you choose one yourself, Halfdoor keeps to it.

## Putting names back

When Claude writes back with labels in its reply, paste the reply into the page to put the real details back. That happens in your browser too.

## Which AI models would my computer run?

Ask Claude, and it gives you a link to [a page about your computer](/computer). The page fills in what your browser knows, and you correct it. You see exactly what would be sent: the kind of computer, its chip if it is a Mac, memory, graphics card memory and free space. Press **Send to Claude** and Claude suggests two to four models and explains them. You can also open the page yourself. Then it makes the suggestions on the spot and sends nothing.

No AI is involved in choosing them. It is a list and a few fixed rules, the same as in Halfdoor for your computer. Speeds are estimates, and each model says whether we tested it.

## Things to ask

- "I have a tenancy agreement I don't want to upload. Can I leave early, and how much notice do I give?"
- "Here's a private contract. Which clauses let the supplier put up its prices?"
- "Which open AI model could I run on my own computer?"

## What it can't do

- **It can miss private details, so use it at your own risk.** Read everything before you send it. Health details, and descriptions that point to one person, are the most likely to be missed. In our newest and largest test, on 60 invented documents, 64 of 1,873 names, addresses, numbers and birth dates in the picked lines (about 3 in 100) were still readable before anyone checked. Most were places described in words, such as "three flights of stairs to your current flat", family words such as "mum", single initials, and ages or birthdays mentioned in passing. The page asks you about words it isn't sure of. With good answers, 61 were still readable, so read the lines yourself too. Health details are much weaker: about 1 in 3 were still readable in that test. In an earlier one with many worded indirectly, such as "can't manage buttons", 6 in 10 were still readable. For a document about health, use [Halfdoor for your computer](https://halfdoor.app). With a model of middling size it left 37 of 340 health details readable, in a test on other files.
- **It can miss a line.** Everything needed was picked for 176 of 180 questions in that test. Claude's answers were checked for 90 of them: 77 were right, 11 were incomplete and 2 were wrong. Claude can't know about a line it didn't get. Check anything important in the document itself.
- **The first visit is a 59 MB download.** Your browser keeps it. With Light it is 47 MB. Your lines show after the first 24 MB. After that visit a one-page letter takes about 2 seconds on a recent laptop, and longer documents take longer.
- **It works best in English.** Other languages haven't been tested.
- **Scans and photos can be misread.** Your browser downloads a reader for them (about 6 MB) the first time. Clear print works best. It can't read handwriting, and a name it misreads may not be hidden. A PDF can have 30 scanned pages at most.
- **Excel files** are read as text, with their hidden rows, columns and sheets. Comments and charts are not read. An older `.xls` file has to be saved as `.xlsx` first.
- It does not read whole folders.

[Halfdoor for your computer](https://halfdoor.app) reads all of those, works in the background, can use stronger models, and never uses this site.

## Help

Ask a question or report a problem on [GitHub](https://github.com/JacksonAndrews17/Halfdoor/issues). Please don't put private details there.
