require('dotenv').config();
const fs = require('fs');

const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChannelType,
  PermissionsBitField,
  SlashCommandBuilder
} = require('discord.js');

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

// FILES
if (!fs.existsSync('./data')) fs.mkdirSync('./data');
if (!fs.existsSync('./data/listings.json')) fs.writeFileSync('./data/listings.json', '[]');
if (!fs.existsSync('./data/config.json')) fs.writeFileSync('./data/config.json', '{}');

const loadListings = () => JSON.parse(fs.readFileSync('./data/listings.json'));
const saveListings = (d) => fs.writeFileSync('./data/listings.json', JSON.stringify(d, null, 2));
const loadConfig = () => JSON.parse(fs.readFileSync('./data/config.json'));
const saveConfig = (d) => fs.writeFileSync('./data/config.json', JSON.stringify(d, null, 2));

// COMMANDS
const commands = [
  new SlashCommandBuilder()
    .setName('list')
    .setDescription('Create listing')
    .addStringOption(o => o.setName('title').setDescription('Item').setRequired(true))
    .addStringOption(o => o.setName('price').setDescription('Price').setRequired(true))
    .addStringOption(o => o.setName('description').setDescription('Description').setRequired(true))
    .addAttachmentOption(o => o.setName('image').setDescription('Image').setRequired(true)),

  new SlashCommandBuilder()
    .setName('setmarket')
    .setDescription('Set market channel')
    .addChannelOption(o => o.setName('channel').setDescription('Market').setRequired(true)),

  new SlashCommandBuilder()
    .setName('setlogs')
    .setDescription('Set logs channel')
    .addChannelOption(o => o.setName('channel').setDescription('Logs').setRequired(true)),

  new SlashCommandBuilder()
    .setName('setcategory')
    .setDescription('Set ticket category')
    .addChannelOption(o => o.setName('category').setDescription('Category').setRequired(true)),

  new SlashCommandBuilder()
    .setName('setstaff')
    .setDescription('Set staff role')
    .addRoleOption(o => o.setName('role').setDescription('Role').setRequired(true))
].map(c => c.toJSON());

const rest = new REST({ version: '10' }).setToken(process.env.TOKEN);

client.once('ready', async () => {
  console.log(`✅ Logged in as ${client.user.tag}`);

  await rest.put(
    Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID),
    { body: commands }
  );
});

// LOG SYSTEM
async function log(guild, title, fields = [], file = null) {
  const cfg = loadConfig();
  if (!cfg.logs) return;

  const ch = await guild.channels.fetch(cfg.logs);

  const embed = new EmbedBuilder()
    .setColor(0x5865F2)
    .setTitle(`📜 ${title}`)
    .addFields(fields)
    .setTimestamp();

  ch.send({ embeds: [embed], files: file ? [file] : [] });
}

// CREATE TICKET
async function createTicket(i, listing, type, offer = null) {

  if (listing.status === 'sold') {
    return i.reply({ content: '❌ This item is already sold.', ephemeral: true });
  }

  const cfg = loadConfig();

  const channel = await i.guild.channels.create({
    name: `${type}-${i.user.username}`,
    type: ChannelType.GuildText,
    parent: cfg.category,
    permissionOverwrites: [
      { id: i.guild.roles.everyone, deny: [PermissionsBitField.Flags.ViewChannel] },
      { id: i.user.id, allow: [PermissionsBitField.Flags.ViewChannel] },
      { id: listing.seller, allow: [PermissionsBitField.Flags.ViewChannel] },
      { id: cfg.staff, allow: [PermissionsBitField.Flags.ViewChannel] }
    ]
  });

  const embed = new EmbedBuilder()
    .setColor(type === 'buy' ? 0x57F287 : 0x5865F2)
    .setTitle(`🧾 ${type.toUpperCase()} - ${listing.title}`)
    .setThumbnail(listing.image)
    .addFields(
      { name: 'Buyer', value: `<@${i.user.id}>`, inline: true },
      { name: 'Seller', value: `<@${listing.seller}>`, inline: true },
      { name: 'Price', value: `$${listing.price} USD`, inline: true },
      ...(offer ? [{ name: 'Offer', value: `$${offer} USD`, inline: true }] : [])
    )
    .setTimestamp();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('close_ticket').setLabel('Close').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId(`sold_${listing.id}`).setLabel('Mark Sold').setStyle(ButtonStyle.Success),
    ...(type === 'offer'
      ? [
          new ButtonBuilder().setCustomId(`accept_${listing.id}`).setLabel('Accept').setStyle(ButtonStyle.Success),
          new ButtonBuilder().setCustomId(`decline_${listing.id}`).setLabel('Decline').setStyle(ButtonStyle.Secondary)
        ]
      : [])
  );

  await channel.send({
    content: `⚠️ **ANTI-SCAM WARNING**
- Do NOT trade in DMs
- Only trust this ticket
- Staff will NEVER ask for money`,
    embeds: [embed],
    components: [row]
  });

  log(i.guild, 'Ticket Created', [
    { name: 'User', value: `<@${i.user.id}>` },
    { name: 'Item', value: listing.title }
  ]);

  i.reply({ content: '✅ Ticket created', ephemeral: true });
}

// TRANSCRIPT
async function saveTranscript(channel) {
  const msgs = await channel.messages.fetch({ limit: 100 });
  const text = msgs.map(m => `${m.author.tag}: ${m.content}`).join('\n');

  const path = `./data/transcript-${channel.id}.txt`;
  fs.writeFileSync(path, text);
  return path;
}

// INTERACTIONS
client.on('interactionCreate', async (i) => {
  const cfg = loadConfig();

  if (i.isChatInputCommand()) {

    if (i.commandName === 'setmarket') {
      cfg.market = i.options.getChannel('channel').id;
      saveConfig(cfg);
      return i.reply('✅ Set');
    }

    if (i.commandName === 'setlogs') {
      cfg.logs = i.options.getChannel('channel').id;
      saveConfig(cfg);
      return i.reply('✅ Set');
    }

    if (i.commandName === 'setcategory') {
      cfg.category = i.options.getChannel('category').id;
      saveConfig(cfg);
      return i.reply('✅ Set');
    }

    if (i.commandName === 'setstaff') {
      cfg.staff = i.options.getRole('role').id;
      saveConfig(cfg);
      return i.reply('✅ Set');
    }

    if (i.commandName === 'list') {

      const image = i.options.getAttachment('image');

      if (!image.contentType?.startsWith('image/')) {
        return i.reply({ content: '❌ Upload valid image', ephemeral: true });
      }

      const id = Date.now().toString();
      const listings = loadListings();

      const embed = new EmbedBuilder()
        .setColor(0x2b2d31)
        .setTitle(`🛒 ${i.options.getString('title')}`)
        .setDescription(i.options.getString('description'))
        .setImage(image.url)
        .addFields(
          { name: '💰 Price', value: `$${i.options.getString('price')} USD`, inline: true },
          { name: '👤 Seller', value: `<@${i.user.id}>`, inline: true }
        )
        .setFooter({ text: `Listing ID: ${id}` });

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`buy_${id}`).setLabel('Buy').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`offer_${id}`).setLabel('Offer').setStyle(ButtonStyle.Primary)
      );

      const channel = await i.guild.channels.fetch(cfg.market);

      const msg = await channel.send({
        content: '@everyone 🆕 New Listing!',
        embeds: [embed],
        components: [row]
      });

      listings.push({
        id,
        seller: i.user.id,
        title: i.options.getString('title'),
        price: i.options.getString('price'),
        image: image.url,
        messageId: msg.id,
        status: 'active'
      });

      saveListings(listings);

      return i.reply({ content: '✅ Posted', ephemeral: true });
    }
  }

  if (i.isButton()) {

    if (i.customId === 'close_ticket') {
      await i.deferUpdate();

      const file = await saveTranscript(i.channel);

      log(i.guild, 'Ticket Closed', [
        { name: 'Channel', value: i.channel.name },
        { name: 'Closed by', value: `<@${i.user.id}>` }
      ], file);

      return i.channel.delete();
    }

    if (i.customId.startsWith('sold_')) {
      await i.deferUpdate();

      const id = i.customId.split('_')[1];
      const listings = loadListings();
      const item = listings.find(l => l.id === id);

      item.status = 'sold';
      saveListings(listings);

      try {
        const channel = await i.guild.channels.fetch(cfg.market);
        const message = await channel.messages.fetch(item.messageId);

        const embed = EmbedBuilder.from(message.embeds[0])
          .setColor(0xED4245)
          .setTitle(`❌ SOLD - ${item.title}`);

        await message.edit({ embeds: [embed], components: [] });
      } catch {}

      return;
    }

    if (i.customId.startsWith('accept_')) {
      await i.deferUpdate();
      await i.channel.send('✅ Offer accepted');
      return;
    }

    if (i.customId.startsWith('decline_')) {
      await i.deferUpdate();
      await i.channel.send('❌ Offer declined');
      return;
    }

    const [type, id] = i.customId.split('_');
    const listing = loadListings().find(l => l.id === id);

    if (listing.status === 'sold') {
      return i.reply({ content: '❌ Already sold.', ephemeral: true });
    }

    if (type === 'buy') return createTicket(i, listing, 'buy');

    if (type === 'offer') {
      const modal = new ModalBuilder()
        .setCustomId(`offer_${id}`)
        .setTitle('Offer');

      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('offer').setLabel('Offer Price').setStyle(TextInputStyle.Short)
        )
      );

      return i.showModal(modal);
    }
  }

  if (i.isModalSubmit()) {
    const id = i.customId.split('_')[1];
    const listing = loadListings().find(l => l.id === id);

    return createTicket(i, listing, 'offer', i.fields.getTextInputValue('offer'));
  }

});

client.login(process.env.TOKEN);