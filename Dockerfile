FROM node:20

WORKDIR /app

COPY package.json ./
RUN npm install && npm install -g pm

COPY . .

EXPOSE 5000

CMD ["npm", "start"]
